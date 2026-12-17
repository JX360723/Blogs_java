#!/bin/bash
# 停止开发环境的三类进程
# 用法：bash scripts/dev-stop.sh
SOCK="/opt/mysql/run/mysqld.sock"

echo "== 前端 =="
pkill -f "node.*vite" && echo "  vite stopped" || echo "  not running"

echo "== 后端 =="
pkill -f "blogs-admin-0.0.1-SNAPSHOT.jar" && echo "  backend stopped" || echo "  not running"

echo "== MySQL =="
if mysqladmin --socket="$SOCK" -uroot -pdev123456 ping >/dev/null 2>&1; then
  mysqladmin --socket="$SOCK" -uroot -pdev123456 shutdown && echo "  mysql stopped"
else
  echo "  not running"
fi
