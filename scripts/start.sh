#!/bin/bash
set -e

cd "$(dirname "$0")/.."

echo "🤖 AI Teams — Production Build & Start"
echo ""

# 检查依赖
if [ ! -d "node_modules" ]; then
  echo "📦 Installing dependencies..."
  npm ci
fi

# 创建数据目录
mkdir -p data

# 生成迁移
if [ ! "$(ls -A drizzle/ 2>/dev/null)" ]; then
  echo "🗄️  Generating migrations..."
  npx drizzle-kit generate
fi

# 构建
echo "🔨 Building..."
npm run build

# 复制 standalone 所需的静态资源
cp -r .next/static .next/standalone/.next/static
[ -d public ] && cp -r public .next/standalone/public
cp -r drizzle .next/standalone/drizzle

echo ""
echo "🚀 Starting production server on http://0.0.0.0:${PORT:-3000}"
echo ""

# 清理占用端口的进程
_PORT="${PORT:-3000}"
_PIDS=$(lsof -ti:"$_PORT" 2>/dev/null || fuser "$_PORT/tcp" 2>/dev/null || true)
if [ -n "$_PIDS" ]; then
  echo "⚠️  Port $_PORT is in use, killing existing processes..."
  echo "$_PIDS" | xargs kill -9 2>/dev/null || true
  sleep 2
fi
# 二次确认
_PIDS2=$(lsof -ti:"$_PORT" 2>/dev/null || fuser "$_PORT/tcp" 2>/dev/null || true)
if [ -n "$_PIDS2" ]; then
  echo "⚠️  Port $_PORT still in use, force killing..."
  echo "$_PIDS2" | xargs kill -9 2>/dev/null || true
  sleep 1
fi

HOSTNAME=0.0.0.0 exec node .next/standalone/server.js
