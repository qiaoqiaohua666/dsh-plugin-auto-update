# 发布到插件市场 — 操作手册

现状：插件本体已开发完成并本地安装通过；市场收录还差 **你的 GitHub 账号 + npm 账号** 两项，
这两项只有你本人能提供（我不能替你注册账号或拿到你的登录凭据）。其余全部就绪，照着跑即可。

## 0. 前置：确认两个账号（你来做，各 2 分钟）

1. GitHub 账号 `https://github.com/join`，记下你的 **用户名**（下面叫 `<OWNER>`）。
2. npm 账号 `https://www.npmjs.com/signup`（发布后插件才能走 registry 自动更新）。

## 1. 替换占位符并发布 npm

```bash
cd dsh-plugin-auto-update-publish
OWNER=<你的GitHub用户名>   # 例如 OWNER=alice

# 替换 package.json 里的 YOUR-GITHUB-USER
sed -i "s/YOUR-GITHUB-USER/$OWNER/g" package.json

# 用 dsh 自带的 node + pnpm 登录并发布
NODE="C:/Users/666/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe"
PNPM="C:/Users/666/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin/pnpm.cjs"
"$NODE" "$PNPM" login      # 交互式，输入 npm 用户名/密码/邮箱(可选 2FA)
"$NODE" "$PNPM" publish --no-git-checks
```

发布后核验（contributing.md 明确要求「看产物不看提示」）：
```bash
# ① latest 指向你的版本
curl -s https://registry.npmjs.org/dsh-plugin-auto-update | grep -o '"latest":"[^"]*"'
# ② tarball 能下载（取 ① 里 version 字段，替换 <VER>）
curl -s https://registry.npmjs.org/dsh-plugin-auto-update | grep -o '"tarball":"[^"]*"'
curl -sL <上面的tarball地址> -o /tmp/t.tgz && tar tzf /tmp/t.tgz | head
# ③ 国内镜像（评审可能走镜像）
curl -X PUT https://registry.npmmirror.com/dsh-plugin-auto-update/sync
```

> 注意：新包名 `npm publish` 返回成功那一刻不一定能装。确认 `dist-tags.latest` = 你的版本、
> 且 `dist.tarball` 能下载，再继续。必要时把同一版本再发一次。

## 2. 建 GitHub 仓库并推送

```bash
# 在 GitHub 网页新建仓库：名字 dsh-plugin-auto-update（public，不要勾 README/.gitignore）
cd dsh-plugin-auto-update-publish
git init
git add -A
git commit -m "dsh-plugin-auto-update v1.0.0"
git branch -M main
git remote add origin https://github.com/$OWNER/dsh-plugin-auto-update.git
git push -u origin main
```

然后（GitHub 网页操作）：
- 给仓库加 topic：`dsh-plugin`（Settings → Topics 或仓库首页右侧齿轮）。
- 仓库 **必须满 1 天** 才能过 CI（`Repo age` 检查，自动重跑，无需重提）。

## 3. 提交市场条目（PR 到 awesome-dsh-plugin）

- 目标仓库：`github.com/awesome-dsh-plugin/awesome-dsh-plugin`
- fork 后在 `data/plugins/` 下新建 **一个文件**：`<OWNER>__dsh-plugin-auto-update.yml`
- 内容用本目录的 `entry.template.yml`（把 `<OWNER>` 替换掉，**删掉注释行**）：

```yaml
url: https://github.com/<OWNER>/dsh-plugin-auto-update
name: <OWNER>/dsh-plugin-auto-update
category: market
description:
  en: Scans the plugin market after DSH starts, lists profile-installed plugins with newer registry versions, and installs the updates automatically (dry-run supported).
  zh: DSH 启动后自动扫描插件市场，列出已安装插件中可用的更新版本并自动安装（支持仅预览不实际更新的 dry-run 模式）。
```

- 打开 PR，PR body 按 `pr-body.md` 的格式自述（我抓取的官方模板要点）：
  - [x] 只加一个文件 `data/plugins/<OWNER>__dsh-plugin-auto-update.yml`
  - [x] 仓库 package.json 声明了 `dsh.bundle`（`dsh.bundle.patch: ./cordis.patch.yml`）
  - [x] 仓库满 1 天（若不满，注明它会被 CI 自动重跑）
  - [x] category 贴切（market / 插件市场与管理；维护者可改）
  - [x] 描述属实、无夸大
  - [x] 仓库有 `dsh-plugin` topic

## 4. 合并后

- 网站自动重建（约 1 天），插件即出现在市场，可 `dsh plugin add dsh-plugin-auto-update` 安装。
- 因为从 npm 装、registry 源、非官方包，`listBundles()` 会返回 `update: 'registry'`，
  插件自身以后也能走 registry 自更新。

## 关键约束（我已核实的硬门槛，别再踩）

- 条目文件名必须 = `url` 推出的 slug：`<OWNER>__dsh-plugin-auto-update.yml`。
- `url` 必须是 `https://github.com/owner/repo` 形状；monorepo 才指到子目录。
- `category` 必须取自官方列表：agi ui usage theme model identity session memory tools wsl browser vision voice docs skill workflow git notify dev security remote market fun。
- `description.en` 必填、单行、句号结尾；含 `: `（冒号+空格）必须加引号。
- `icon`（可选）必须是 GitHub 托管的位图 png/jpg/jpeg/webp（本插件当前用 SVG，需转 PNG 或用它），
  `tarball`（可选）必须是 GitHub Release 的 `.tgz`。
- 一个 PR 最多 3 条；本插件 1 条即可。
- 别手工编辑 README（由 `data/plugins/*.yml` 生成）。
