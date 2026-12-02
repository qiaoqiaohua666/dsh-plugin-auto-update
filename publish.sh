#!/usr/bin/env bash
# dsh-plugin-auto-update 发布脚本：./publish.sh <github-owner>
set -euo pipefail

NODE="C:/Users/666/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe"
PNPM="C:/Users/666/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin/pnpm.cjs"

OWNER="${1:-}"
if [ -z "$OWNER" ]; then
  echo "用法: ./publish.sh <github-owner>   例如: ./publish.sh alice"
  exit 1
fi

DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

echo "==> 替换 YOUR-GITHUB-USER -> $OWNER (package.json)"
sed -i "s/YOUR-GITHUB-USER/$OWNER/g" package.json

echo "==> 生成市场条目 entry/${OWNER}__dsh-plugin-auto-update.yml"
mkdir -p entry
cat > "entry/${OWNER}__dsh-plugin-auto-update.yml" <<EOF
url: https://github.com/${OWNER}/dsh-plugin-auto-update
name: ${OWNER}/dsh-plugin-auto-update
category: market
description:
  en: Scans the plugin market after DSH starts, lists profile-installed plugins with newer registry versions, and installs the updates automatically (dry-run supported).
  zh: DSH 启动后自动扫描插件市场，列出已安装插件中可用的更新版本并自动安装（支持仅预览不实际更新的 dry-run 模式）。
EOF
echo "==> 条目已写入 entry/${OWNER}__dsh-plugin-auto-update.yml（记得提交时删掉本脚本不涉及的原模板注释）"

echo "==> npm 登录（交互式）"
"$NODE" "$PNPM" login

echo "==> 发布 npm"
"$NODE" "$PNPM" publish --no-git-checks

echo "==> 核验 registry"
curl -s "https://registry.npmjs.org/dsh-plugin-auto-update" | grep -o '"latest":"[^"]*"' || true
curl -s "https://registry.npmjs.org/dsh-plugin-auto-update" | grep -o '"tarball":"[^"]*"' || true

echo
echo "==> 完成。剩余步骤（网页/人工）："
echo "1. 建 GitHub 仓库 $OWNER/dsh-plugin-auto-update 并 push（见 PUBLISH.md 第2节）"
echo "2. 加 topic: dsh-plugin"
echo "3. 等仓库满 1 天"
echo "4. fork awesome-dsh-plugin，把 entry/${OWNER}__dsh-plugin-auto-update.yml 提交为 data/plugins/${OWNER}__dsh-plugin-auto-update.yml 并开 PR"
