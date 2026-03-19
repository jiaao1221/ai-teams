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

echo ""
echo "🚀 Starting production server on http://localhost:${PORT:-3000}"
echo ""

exec node .next/standalone/server.js
