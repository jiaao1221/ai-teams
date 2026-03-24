#!/bin/bash
set -e

cd "$(dirname "$0")/.."

echo "🤖 AI Teams — Starting..."
echo ""

# 检查 node_modules
if [ ! -d "node_modules" ]; then
  echo "📦 Installing dependencies..."
  npm install
fi

# 创建数据目录
mkdir -p data

# 生成迁移（如果 drizzle 目录为空）
if [ ! "$(ls -A drizzle/ 2>/dev/null)" ]; then
  echo "🗄️  Generating database migrations..."
  npx drizzle-kit generate
fi

# 运行迁移初始化数据库
echo "🗄️  Running database migrations..."
node -e "
const { createDb } = require('./src/lib/db/index');
const { migrate } = require('drizzle-orm/better-sqlite3/migrator');
const db = createDb(process.env.DATABASE_URL || './data/ai-teams.db');
migrate(db, { migrationsFolder: './drizzle' });
console.log('   Database ready.');
" 2>/dev/null || echo "   (Migrations will run on first request)"

# 检查 .env.local
if [ ! -f ".env.local" ]; then
  echo "⚠️  No .env.local found. Copying from .env.example..."
  cp .env.example .env.local
  echo "   Please edit .env.local to add your API keys."
fi

echo ""
echo "🚀 Starting development server on http://localhost:${PORT:-3000}"
echo "   Press Ctrl+C to stop"
echo ""

# 清理占用端口的进程
_PORT="${PORT:-3000}"
_PIDS=$(lsof -ti:"$_PORT" 2>/dev/null || true)
if [ -n "$_PIDS" ]; then
  echo "⚠️  Port $_PORT is in use, killing existing processes..."
  echo "$_PIDS" | xargs kill -9 2>/dev/null || true
  sleep 1
fi

# 绑定到 0.0.0.0 允许公网访问
# Turbopack HMR WebSocket 会自动适配访问的主机名
exec npx next dev -H 0.0.0.0 -p "$_PORT"
