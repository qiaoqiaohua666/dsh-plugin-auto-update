/**
 * DSH 插件自动更新
 *
 * DSH 启动（apply 激活）后，识别插件市场/注册源，检索"你安装的"插件
 * 是否有新版本，并逐个自动更新。只处理 profile 里以 registry 依赖安装的
 * 插件（BundleInfo.installed === true && update === 'registry'）；
 * 随发行版附带、未安装、以及 Git 安装的插件一律不动。
 *
 * 这是一个 Host-only bundle：纯 JS、无运行时依赖、不 import schemastery。
 * 配置直接写在本插件的 cordis.patch.yml 行内 config 里，见 README。
 */

/** 强依赖：插件管理器必须存在，否则本插件不激活。 */
export const inject = ['pluginManager']

/** 默认配置，与行内 config 合并（config 为可选、可为空）。 */
const DEFAULTS = {
  /** 激活后首次扫描前的等待毫秒数（让 profile 先启动完成）。 */
  startDelayMs: 30_000,
  /** 周期性复查间隔毫秒数；0 表示每次启动只扫描一次。 */
  rescanIntervalMs: 0,
  /** 跳过带 prerelease 后缀的版本。 */
  skipPrerelease: true,
  /** 跳过被 registry 标记为 deprecated 的版本。 */
  skipDeprecated: true,
  /** 只报告、不安装。 */
  dryRun: false,
  /** 只考虑这些 bundle 名；空数组表示全部已安装的。 */
  include: [],
  /** 这些 bundle 名永不更新。 */
  exclude: [],
}

/** 读取合并后的配置（config 可能为 undefined 或缺字段）。 */
function resolved(config) {
  const base = { ...DEFAULTS }
  if (config && typeof config === 'object') {
    for (const key of Object.keys(DEFAULTS)) {
      if (config[key] !== undefined) base[key] = config[key]
    }
  }
  return base
}

/**
 * 从 listVersions 结果里挑出要更新到的版本。
 * listVersions 只返回比已安装版本"新"的版本（newest first），
 * 所以取第一个同时满足过滤条件的即可。
 *
 * 返回值里额外带回 `registry`，供 updateBundle 透传，保证从
 * 真正应答 listVersions 的那个注册源安装，而不是退回默认源。
 */
function pickVersion(listing, config) {
  if (listing.status !== 'listed') return null
  for (const version of listing.versions) {
    // 版本未声明 dsh.bundle 时不能替换 bundle，直接跳过（防御式：仅明确 true 才采信）。
    if (version.bundle !== true) continue
    // 与运行中 DSH 不兼容（engines.dsh / peer 拒绝）的版本跳过。
    if (version.incompatible !== undefined) continue
    if (config.skipPrerelease && version.prerelease) continue
    if (config.skipDeprecated && version.deprecated !== undefined) continue
    return { version, registry: listing.registry }
  }
  return null
}

/** 识别插件市场：注册源 + （可选）市场索引地址。 */
async function identifyMarket(ctx) {
  const manager = ctx.pluginManager
  const report = { registries: null, marketIndexes: null }

  try {
    const regs = await manager.registries()
    report.registries = {
      registry: regs.registry,
      fallbackRegistries: regs.fallbackRegistries ?? [],
      resolved: regs.resolved ?? null,
    }
  } catch (error) {
    report.registries = { error: error instanceof Error ? error.message : String(error) }
  }

  // pluginMarket 是可选服务：缺失时只报告为 null，不影响更新主流程。
  const market = ctx.get('pluginMarket')
  if (market && typeof market.listIndexes === 'function') {
    try {
      report.marketIndexes = await market.listIndexes()
    } catch (error) {
      report.marketIndexes = { error: error instanceof Error ? error.message : String(error) }
    }
  }
  return report
}

/** 单次扫描：识别市场 → 检索已安装插件 → 逐个更新。 */
async function scanOnce(ctx, config) {
  const manager = ctx.pluginManager
  const market = await identifyMarket(ctx)

  const bundles = await manager.listBundles()
  const candidates = bundles.filter((bundle) =>
    bundle.installed === true
    && bundle.update === 'registry'
    && !config.exclude.includes(bundle.name)
    && (config.include.length === 0 || config.include.includes(bundle.name)),
  )

  const updated = []
  const skipped = []
  const failed = []
  let restartRequired = false

  // 串行更新：bundle 更新会占用 profile 包锁，并发会冲突。
  for (const bundle of candidates) {
    try {
      const listing = await manager.listVersions(bundle.name)
      const picked = pickVersion(listing, config)
      if (picked === null) {
        skipped.push({
          name: bundle.name,
          reason: listing.status === 'listed' ? 'up-to-date' : (listing.reason ?? listing.problem ?? 'unknown'),
        })
        continue
      }

      const { version, registry } = picked

      if (config.dryRun) {
        updated.push({ name: bundle.name, from: bundle.version, to: version.version, dryRun: true })
        continue
      }

      // 透传应答注册源，避免退回默认源导致版本不一致。
      const result = await manager.updateBundle(bundle.name, version.version, { registry })
      const application = result.result.application

      if (application === 'applied' || application === 'restart-required') {
        if (application === 'restart-required') restartRequired = true
        updated.push({
          name: bundle.name,
          from: result.from,
          to: result.to,
          application,
          ...(result.result.restartReason !== undefined ? { restartReason: result.result.restartReason } : {}),
        })
        ctx.logger?.info?.('plugin-auto-update: updated %s %s -> %s (%s)', bundle.name, result.from, result.to, application)
      } else {
        // overridden：更高优先级层获胜，本次更新未生效；failed/cancelled：失败或取消。
        const error = result.result.error
        const diagnostic = error?.diagnostic ?? error?.code ?? application
        const restore = result.restore
        failed.push({
          name: bundle.name,
          to: version.version,
          application,
          diagnostic,
          ...(restore ? { restoredTo: restore.application === 'applied' || restore.application === 'restart-required' ? result.from : undefined } : {}),
        })
        ctx.logger?.warn?.('plugin-auto-update: update of %s to %s not applied (%s): %s', bundle.name, version.version, application, diagnostic)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      failed.push({ name: bundle.name, diagnostic: message })
      ctx.logger?.warn?.('plugin-auto-update: error while updating %s: %s', bundle.name, message)
    }
  }

  const summary = {
    market,
    candidates: candidates.map((bundle) => ({ name: bundle.name, version: bundle.version })),
    updated,
    skipped,
    failed,
    restartRequired,
    dryRun: config.dryRun,
  }
  ctx.emit('plugin-auto-update/scan', summary)
  return summary
}

export function apply(ctx, config) {
  const settings = resolved(config)
  ctx.effect(() => {
    let timer = undefined
    let interval = undefined
    let running = false

    const runScan = async () => {
      if (running) return
      running = true
      try {
        await scanOnce(ctx, settings)
      } catch (error) {
        ctx.logger?.warn?.('plugin-auto-update: scan failed: %s', error instanceof Error ? error.message : String(error))
      } finally {
        running = false
      }
    }

    // 首次扫描延迟到 profile 启动完成后；可选周期性复查。
    timer = setTimeout(() => {
      void runScan()
      if (settings.rescanIntervalMs > 0) {
        interval = setInterval(() => { void runScan() }, settings.rescanIntervalMs)
      }
    }, settings.startDelayMs)

    return () => {
      clearTimeout(timer)
      if (interval !== undefined) clearInterval(interval)
    }
  }, 'plugin-auto-update: scheduled scans')
}
