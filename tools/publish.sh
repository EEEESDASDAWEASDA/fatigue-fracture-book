#!/bin/sh
# 把电子书的最新内容同步到公开网站。
# 用法（在“电子书”文件夹里）：  sh tools/publish.sh "这次更新了什么"
# 前提：这个文件夹已经关联到 GitHub 仓库，并且本机已登录 GitHub（gh auth login）。
set -e
cd "$(dirname "$0")/.."

# 先检查并重新生成书的数据；有错误就停下，不会把坏内容发出去。
python3 tools/build.py

git add -A
if git diff --cached --quiet; then
  echo "没有新的改动，网站已是最新。"
  exit 0
fi
git commit -q -m "${1:-更新内容}"
git push -q
echo "已推送。网站通常在一两分钟内更新，浏览器里刷新即可看到。"
