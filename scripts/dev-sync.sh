#!/bin/bash
# 把云盘项目目录的源码同步到本地构建/运行副本 /opt/work/Blogs_java
# 用法：bash scripts/dev-sync.sh
set -euo pipefail

SRC="/Coze/Drive/Agent的新项目/Blogs_java"
DST="/opt/work/Blogs_java"

mkdir -p "$DST"

echo "[sync] $SRC -> $DST"
cd "$SRC"
tar -cf - \
  --exclude='./.git' \
  --exclude='./frontend/node_modules' \
  --exclude='./frontend/dist' \
  --exclude='./*/target' \
  --exclude='./uploads' \
  . | tar -xf - -C "$DST"

echo "[sync] done"
