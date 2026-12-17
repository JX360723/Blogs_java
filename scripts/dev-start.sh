#!/bin/bash
# 一键拉起 MySQL + 后端 + 前端（开发环境）
# 用法：bash scripts/dev-start.sh
# 注意：本沙箱里直接 nohup 启动的进程会随命令结束被回收，
#       实际重启请让 Agent 用后台任务执行 /opt/mysql/start.sh、run-backend.sh、run-frontend.sh

SOCK="/opt/mysql/run/mysqld.sock"
DB_PASS="dev123456"

echo "== 1/3 MySQL =="
if mysqladmin --socket="$SOCK" -uroot -p"$DB_PASS" ping >/dev/null 2>&1; then
  echo "  already running"
else
  rm -f "$SOCK" "$SOCK.lock" /opt/mysql/run/mysqld.pid
  setsid nohup /opt/mysql/start.sh >/opt/mysql/log/stdout.log 2>&1 &
  for i in $(seq 1 30); do
    sleep 1
    mysqladmin --socket="$SOCK" -uroot -p"$DB_PASS" ping >/dev/null 2>&1 && break
  done
  mysqladmin --socket="$SOCK" -uroot -p"$DB_PASS" ping 2>&1 | tail -1
fi

echo "== 2/3 后端 :8080 =="
if curl -s --max-time 3 http://localhost:8080/actuator/health >/dev/null 2>&1; then
  echo "  already running"
else
  setsid nohup /opt/work/Blogs_java/run-backend.sh >/opt/work/backend.log 2>&1 &
  echo "  starting, log: /opt/work/backend.log"
fi

echo "== 3/3 前端 :5173 =="
if curl -s --max-time 3 http://localhost:5173 >/dev/null 2>&1; then
  echo "  already running"
else
  setsid nohup /opt/work/Blogs_java/run-frontend.sh >/opt/work/frontend.log 2>&1 &
  echo "  starting, log: /opt/work/frontend.log"
fi

echo
echo "后端健康检查：curl -s http://localhost:8080/actuator/health"
echo "前端页面：    http://localhost:5173"
