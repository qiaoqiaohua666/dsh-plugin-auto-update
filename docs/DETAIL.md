# Plugin auto-update

DSH 启动后，本插件会短暂等待，读取插件管理器列出的每一个 bundle，只更新那些
**作为 profile 依赖从 npm registry 安装**的插件。随发行版附带、未安装、Git 安装的插件一律不碰。

每次扫描会先识别市场/注册源，然后对每个候选读取其比当前更新的版本，
选择最新且声明了 `dsh.bundle`、兼容当前 DSH、非 prerelease、非 deprecated 的版本，
再通过 `pluginManager.updateBundle(name, version, { registry })` 逐个（串行）安装，
注册源透传自 `listVersions` 实际应答的那一个。`dryRun: true` 时只报告、不安装。

可用 `startDelayMs`、`rescanIntervalMs`、`skipPrerelease`、`skipDeprecated`、`dryRun`、
`include`、`exclude` 在本插件行的 `config` 里配置。
