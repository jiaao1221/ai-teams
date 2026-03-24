# GitHub 集成指南

将 Teams AI 并行开发系统与 GitHub PR 流程集成，实现自动代码审核和门禁。

## 功能特性

- **自动代码审核**: PR 创建/更新时自动触发 AI 审核
- **并行审核**: 多个 Agent 同时审核不同文件
- **PR 评论**: 审核结果自动评论到 PR
- **状态检查**: 设置 GitHub Status Check，作为合并门禁
- **重试机制**: 审核失败时自动重试，并带上审核意见

## 配置步骤

### 1. 创建 GitHub App 或个人访问令牌

**选项 A: 个人访问令牌 (推荐用于个人项目)**
1. 访问 GitHub Settings -> Developer settings -> Personal access tokens
2. 生成新令牌，权限需要:
   - `repo` - 访问仓库
   - `pull_requests:write` - 创建 PR 评论
   - `statuses:write` - 创建状态检查

**选项 B: GitHub App (推荐用于团队项目)**
1. 访问 GitHub Settings -> Developer settings -> GitHub Apps
2. 创建新 App，设置权限:
   - Pull requests: Read & Write
   - Statuses: Read & Write
   - Contents: Read

### 2. 配置环境变量

在项目根目录创建 `.env.local`:

```env
# GitHub 配置
GITHUB_TOKEN=ghp_your_token_here
GITHUB_WEBHOOK_SECRET=your_webhook_secret

# Anthropic API (用于 AI 审核)
ANTHROPIC_API_KEY=sk-ant-api03-your-key
```

### 3. 配置 GitHub Webhook

1. 进入仓库 Settings -> Webhooks
2. 添加 Webhook:
   - **Payload URL**: `https://your-domain.com/api/github/webhook`
   - **Content type**: `application/json`
   - **Secret**: 与 `GITHUB_WEBHOOK_SECRET` 相同
   - **Events**: 选择 "Pull requests"

### 4. 配置分支保护规则

1. 进入仓库 Settings -> Branches
2. 添加规则:
   - **Branch name pattern**: `main` (或你的默认分支)
   - **Require status checks to pass**: ✅ 启用
   - **Status checks**: 添加 `teams-ai-review`
   - **Require pull request reviews**: ✅ 建议启用

### 5. 启用 GitHub Actions

工作流文件已创建在 `.github/workflows/code-review.yml`，会自动运行。

## 工作流程

```
开发者创建 PR
       ↓
GitHub Webhook 触发
       ↓
Teams 系统创建并行审核任务
       ↓
多个 Agent 并行审核代码
       ↓
审核结果汇总
       ↓
提交 PR 评论 + 状态检查
       ↓
┌─────────────────────────────┐
│  审核通过?                    │
└─────────────────────────────┘
       ↓ Yes              ↓ No
  可以合并          PR 评论显示失败
                          ↓
                     开发者修复
                          ↓
                     推送新提交
                          ↓
                     重新触发审核
```

## 审核规则

### 代码质量检查
- ✅ ESLint 规则验证
- ✅ TypeScript 类型检查
- ✅ 圈复杂度检查 (函数复杂度 < 5)
- ✅ 禁止 `console.log` 等调试代码
- ✅ 禁止 `any` 类型

### 安全检查
- 🚫 禁止使用 `eval()`
- 🚫 禁止 `innerHTML` 赋值
- 🚫 禁止硬编码密码/密钥
- 🚫 禁止命令注入风险代码

### 测试要求
- ✅ 新功能必须有单元测试
- ✅ 测试覆盖率 > 80%
- ✅ 所有测试必须通过

## 自定义配置

### 调整审核规则

编辑 `scripts/ai-code-review.js` 修改检查规则。

### 配置重试次数

在 `.github/workflows/code-review.yml` 中设置:

```yaml
- name: Run AI Code Review
  env:
    MAX_RETRIES: 3  # 最大重试次数
```

### 忽略某些文件

在 `.github/workflows/code-review.yml` 中:

```yaml
- name: Get changed files
  uses: tj-actions/changed-files@v42
  with:
    files_ignore: |
      **/*.md
      **/*.json
      **/generated/**
```

## 监控和调试

### 查看审核日志

1. 进入 PR 页面
2. 点击 "Checks" 标签
3. 查看 "AI Code Review & Gate" 详情

### 本地测试

```bash
# 运行审核脚本
node scripts/ai-code-review.js --files "src/app.ts src/lib/utils.ts"

# 查看结果
cat ai-review-result.json
```

### Webhook 调试

```bash
# 使用 ngrok 暴露本地服务
ngrok http 3000

# 配置 Webhook URL 为 ngrok 地址
# https://your-ngrok.ngrok.io/api/github/webhook
```

## 故障排除

### Webhook 未触发
1. 检查 Webhook URL 是否可访问
2. 检查 Webhook Secret 是否匹配
3. 查看 GitHub Webhook 投递记录

### 审核状态未显示
1. 检查 `GITHUB_TOKEN` 权限
2. 检查仓库是否启用了分支保护
3. 查看 Actions 日志

### AI 审核失败
1. 检查 `ANTHROPIC_API_KEY` 是否有效
2. 查看 API 配额
3. 检查模型名称是否正确

## 安全注意事项

1. **不要**将 `GITHUB_TOKEN` 或 `ANTHROPIC_API_KEY` 提交到代码仓库
2. **不要**在 PR 评论中暴露敏感信息
3. **建议**使用 GitHub Secrets 存储密钥
4. **建议**为 Webhook 设置强密码

## 参考文档

- [GitHub Webhooks](https://docs.github.com/en/webhooks)
- [GitHub Status API](https://docs.github.com/en/rest/commits/statuses)
- [GitHub Pull Request API](https://docs.github.com/en/rest/pulls)
