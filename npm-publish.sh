#!/usr/bin/env bash
# npm 一键发布脚本：./npm-publish.sh <npm_token>
# 用法：把 npm_ 开头的 token 作为第一个参数传入（或 export NPM_TOKEN）。
set -euo pipefail

NODE="C:/Users/666/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe"
PNPM="C:/Users/666/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin/pnpm.cjs"

TOKEN="${1:-${NPM_TOKEN:-}}"
if [ -z "$TOKEN" ]; then
  echo "用法: ./npm-publish.sh <npm_开头的token>   或   NPM_TOKEN=xxx ./npm-publish.sh"
  exit 1
fi

DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

echo "==> 写入 .npmrc（发布完即删）"
printf '//registry.npmjs.org/:_authToken=%s\n' "$TOKEN" > .npmrc

cleanup() { rm -f .npmrc; }
trap cleanup EXIT

echo "==> 确认身份"
"$NODE" "$PNPM" whoami --registry https://registry.npmjs.org/

echo "==> 发布（正式 latest）"
"$NODE" "$PNPM" publish --no-git-checks --access public --registry https://registry.npmjs.org/

echo
echo "==> 核验 registry"
curl -s "https://registry.npmjs.org/dsh-plugin-auto-update" | grep -o '"latest":"[^"]*"' || true
curl -s "https://registry.npmjs.org/dsh-plugin-auto-update" | grep -o '"tarball":"[^"]*"' || true
echo
echo "==> 完成。"
