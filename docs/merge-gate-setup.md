# 🔒 代码提交门禁完整配置指南

本指南帮助你在 **GitHub** 上配置完整的代码提交门禁系统，包括 **pre-commit hooks** 和 **CI/CD 门禁**。

## 📋 目录

1. [快速开始](#快速开始)
2. [本地门禁 (Pre-commit Hooks)](#本地门禁)
3. [GitHub Actions 门禁](#github-actions-门禁)
4. [分支保护规则](#分支保护规则)
5. [门禁流程图](#门禁流程图)
6. [故障排除](#故障排除)

---

## 快速开始

### 1. 安装依赖

```bash
# 安装 husky 和相关工具
npm install --save-dev husky lint-staged @commitlint/config-conventional @commitlint/cli

# 运行设置脚本
node scripts/setup-hooks.js
```

### 2. 配置环境变量

在项目根目录创建 `.env.local`：

```env
# GitHub Token (用于 CI)
GITHUB_TOKEN=ghp_your_token

# Anthropic API Key (用于 AI 审核)
ANTHROPIC_API_KEY=sk-ant-api03-your_key

# Webhook Secret (用于验证)
GITHUB_WEBHOOK_SECRET=your_webhook_secret
```

---

## 本地门禁

### Pre-commit Hooks 层级

```
┌─────────────────────────────────────────────────────────────┐
│  git commit                                                 │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  1. pre-commit                                      │   │
│  │     • ESLint 检查                                   │   │
│  │     • TypeScript 类型检查                           │   │
│  │     • Prettier 格式检查                             │   │
│  │     • 测试文件存在性检查                             │   │
│  │     • 简单密钥扫描                                   │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  2. commit-msg                                      │   │
│  │     • Conventional Commits 格式验证                 │   │
│  │     • 消息长度检查                                  │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ✓ 提交完成                                                │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  git push                                                   │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  3. pre-push                                        │   │
│  │     • 分支名称验证                                  │   │
│  │     • 禁止直接推送到 main                           │   │
│  │     • 完整测试套件                                  │   │
│  │     • 生产构建检查                                  │   │
│  │     • 未提交更改检查                                │   │
│  │     • 提交数量警告                                  │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ✓ 推送完成                                                │
└─────────────────────────────────────────────────────────────┘
```

### 提交消息规范

使用 **Conventional Commits** 格式：

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

**类型说明：**

| 类型 | 说明 | 示例 |
|------|------|------|
| `feat` | 新功能 | `feat: add user login` |
| `fix` | Bug 修复 | `fix: resolve null pointer` |
| `docs` | 文档更新 | `docs: update API docs` |
| `style` | 代码格式 | `style: fix indentation` |
| `refactor` | 重构 | `refactor: simplify logic` |
| `test` | 测试相关 | `test: add unit tests` |
| `chore` | 构建/工具 | `chore: update dependencies` |
| `ci` | CI/CD 配置 | `ci: add github actions` |
| `build` | 构建系统 | `build: update webpack` |
| `perf` | 性能优化 | `perf: improve query speed` |

**示例：**

```bash
# 简单提交
git commit -m "feat: add dark mode toggle"

# 带 scope 的提交
git commit -m "fix(auth): resolve token expiration bug"

# 带描述的提交
git commit -m "feat(api): add rate limiting

- Implement token bucket algorithm
- Add configurable limits per endpoint
- Include rate limit headers in response"
```

---

## GitHub Actions 门禁

### 工作流概览

文件: `.github/workflows/gate-check.yml`

```
┌─────────────────────────────────────────────────────────────┐
│  Pull Request Created                                       │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Stage 1: Quick Checks                              │   │
│  │  ⚡ 快速反馈 (1-2s)                                  │   │
│  │     • [skip ci] 检查                                │   │
│  │     • 提交消息格式检查                               │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Stage 2: Code Quality                              │   │
│  │  🔍 代码质量 (10-30s)                                │   │
│  │     • ESLint (0 warnings)                           │   │
│  │     • Prettier 格式检查                             │   │
│  │     • TypeScript 类型检查                           │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Stage 3: Test Gate                                 │   │
│  │  🧪 测试门禁 (30-120s)                               │   │
│  │     • 单元测试全部通过                               │   │
│  │     • 覆盖率 ≥ 80%                                   │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Stage 4: Security Gate                             │   │
│  │  🔒 安全检查 (10-20s)                                │   │
│  │     • npm audit (no moderate+)                      │   │
│  │     • Secret 扫描                                   │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Stage 5: Final Gate                                │   │
│  │  🚦 最终门禁                                         │   │
│  │     • 汇总所有检查结果                               │   │
│  │     • 创建 Status Check                             │   │
│  │     • 更新 PR Label                                 │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ✅ All gates passed → PR can be merged                    │
└─────────────────────────────────────────────────────────────┘
```

### 门禁配置参数

在 `.github/workflows/gate-check.yml` 顶部修改：

```yaml
env:
  NODE_VERSION: '20'           # Node.js 版本
  MIN_COVERAGE: 80             # 最小测试覆盖率 (%)
```

---

## 分支保护规则

### 配置步骤

1. **进入仓库设置**
   ```
   GitHub Repo → Settings → Branches
   ```

2. **添加分支保护规则**

   点击 "Add rule"，配置如下：

   #### 基础设置
   - **Branch name pattern**: `main` (或 `master`, `develop`)

   #### 保护选项 ✅

   ```
   ☑️ Restrict pushes that create files larger than 100 MB
   ☑️ Restrict deletions
   ☑️ Require linear history (可选，用于 squash merge)
   ☑️ Require deployments to succeed before merging (如有部署)
   ☑️ Require signed commits (可选，安全要求)
   ```

   #### 必需的 PR 审查 ✅

   ```
   ☑️ Require a pull request before merging
   ☐ Require approvals: 1  (根据需要调整)
   ☐ Dismiss stale PR approvals when new commits are pushed
   ☐ Require review from CODEOWNERS
   ☐ Restrict who can dismiss pull request reviews
   ```

   #### 必需的状态检查 ✅ (关键！)

   ```
   ☑️ Require status checks to pass before merging
   ☑️ Require branches to be up to date before merging

   搜索并添加以下检查：

   ✓ 🔍 Code Quality
   ✓ 🧪 Test Gate
   ✓ 🔒 Security Gate
   ✓ 🚦 Merge Gate
   ✓ 🚦 Final Gate
   ```

   #### 其他约束 ✅

   ```
   ☑️ Require conversation resolution before merging
   ☑️ Require signed commits (可选)
   ☑️ Include administrators (建议开启，管理员也要遵守)
   ```

3. **保存规则**

   点击 "Create" 或 "Save changes"

### 效果展示

配置成功后，PR 页面会显示：

```
┌─────────────────────────────────────────────────────────┐
│  Merge pull request #42                                 │
│                                                         │
│  ✅ All checks have passed                              │
│  4 successful checks                                    │
│                                                         │
│  🔍 Code Quality — Passed                               │
│  🧪 Test Gate — Passed                                  │
│  🔒 Security Gate — Passed                              │
│  🚦 Merge Gate — Passed                                 │
│                                                         │
│  [ Merge pull request ]  ← 绿色按钮，可点击              │
└─────────────────────────────────────────────────────────┘
```

如果检查失败：

```
┌─────────────────────────────────────────────────────────┐
│  Merge pull request #42                                 │
│                                                         │
│  ❌ Some checks were not successful                     │
│  1 failing, 3 successful checks                         │
│                                                         │
│  🔍 Code Quality — Failed                               │
│  ⚠️ ESLint found 3 errors                               │
│                                                         │
│  [ Merge pull request ]  ← 灰色按钮，不可点击            │
└─────────────────────────────────────────────────────────┘
```

---

## 门禁流程图

### 完整流程

```
                    Developer Workflow
                    ══════════════════
                           │
                           ▼
                    ┌──────────────┐
                    │  Code Change │
                    └──────┬───────┘
                           │
           ┌───────────────┼───────────────┐
           │               │               │
           ▼               ▼               ▼
    ┌────────────┐ ┌────────────┐ ┌────────────┐
    │   Write    │ │   Write    │ │   Write    │
    │    Code    │ │   Tests    │ │    Docs    │
    └─────┬──────┘ └─────┬──────┘ └─────┬──────┘
           │               │               │
           └───────────────┼───────────────┘
                           │
                           ▼
                    ┌──────────────┐
                    │  git commit  │◄────┐
                    └──────┬───────┘     │
                           │              │
                    ┌──────▼───────┐     │
                    │ Pre-commit   │     │
                    │   Hooks      │     │
                    │ • Lint       │     │
                    │ • Format     │     │
                    │ • Type check │     │
                    └──────┬───────┘     │
                           │ Pass/Fail   │
              ┌────────────┼────────────┐│
              ▼ Fail       ▼ Pass       ││
        ┌──────────┐  ┌──────────┐     ││
        │ ❌ Block │  │ ✓ Commit │─────┘│
        │  Commit  │  └──────────┘      │
        └──────────┘                    │
                                        ▼
                    ┌──────────────────────────┐
                    │      git push            │◄────────┐
                    └──────────┬───────────────┘         │
                               │                        │
                    ┌──────────▼───────────┐            │
                    │    Pre-push Hook     │            │
                    │ • Branch validation  │            │
                    │ • Full test suite    │            │
                    │ • Build check        │            │
                    └──────────┬───────────┘            │
                               │ Pass/Fail              │
                  ┌────────────┼────────────┐           │
                  ▼ Fail       ▼ Pass       │           │
            ┌──────────┐  ┌──────────┐     │           │
            │ ❌ Block │  │ ✓ Push   │─────┘           │
            │   Push   │  └──────────┘                 │
            └──────────┘                               │
                                                       │
                            GitHub Actions             │
                            ═══════════════════        │
                                                       │
                    ┌─────────────────────────┐        │
                    │    Pull Request Open    │◄───────┘
                    └───────────┬─────────────┘
                                │
                    ┌───────────▼───────────┐
                    │     GitHub Actions    │
                    │   ┌───────────────┐   │
                    │   │  Quick Check  │   │
                    │   └───────┬───────┘   │
                    │   ┌───────▼───────┐   │
                    │   │  Code Quality │   │
                    │   └───────┬───────┘   │
                    │   ┌───────▼───────┐   │
                    │   │   Test Gate   │   │
                    │   └───────┬───────┘   │
                    │   ┌───────▼───────┐   │
                    │   │ Security Gate │   │
                    │   └───────┬───────┘   │
                    │   ┌───────▼───────┐   │
                    │   │  Final Gate   │   │
                    │   └───────┬───────┘   │
                    └───────────┼───────────┘
                                │ Pass/Fail
              ┌─────────────────┼─────────────────┐
              ▼ Fail                              ▼ Pass
    ┌──────────────────┐              ┌──────────────────────┐
    │ ❌ PR Blocked    │              │ ✅ Ready to Merge    │
    │ • PR Comment     │              │ • Green Button       │
    │ • Status Check   │              │ • Auto-merge (opt)   │
    │ • Label: failed  │              │ • Label: passed      │
    └────────┬─────────┘              └──────────┬───────────┘
             │                                    │
             │                                    ▼
             │                         ┌────────────────────┐
             │                         │  Developer Review  │
             │                         └────────┬───────────┘
             │                                    │
             └────────────────────────────────────┘
                               │
                               ▼
                    ┌──────────────────┐
                    │  Merge to Main   │
                    └──────────────────┘
```

---

## 故障排除

### 本地问题

#### Pre-commit hook 不执行

```bash
# 检查 husky 是否安装
npx husky --version

# 重新安装
npm run prepare

# 检查 hook 是否可执行
ls -la .husky/
chmod +x .husky/*
```

#### 提交被阻止

```bash
# 查看具体错误
# 1. ESLint 错误
npm run lint -- --fix

# 2. 格式问题
npx prettier --write src/

# 3. TypeScript 错误
npx tsc --noEmit

# 4. 临时绕过 (不推荐)
git commit --no-verify -m "..."
```

### GitHub Actions 问题

#### 检查未运行

1. 检查 workflow 文件语法
2. 确认文件路径: `.github/workflows/*.yml`
3. 检查 GitHub Actions 是否启用: Settings → Actions → General

#### Status Check 未显示

```bash
# 检查 GitHub API
curl -H "Authorization: token $GITHUB_TOKEN" \
  https://api.github.com/repos/OWNER/REPO/commits/SHA/status
```

#### 权限问题

确保 `GITHUB_TOKEN` 有足够权限：
- `contents: read`
- `pull-requests: write`
- `checks: write`
- `statuses: write`

---

## 参考文档

- [GitHub Branch Protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- [GitHub Status Checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/about-status-checks)
- [Husky Documentation](https://typicode.github.io/husky/)
- [Conventional Commits](https://www.conventionalcommits.org/)
- [ESLint](https://eslint.org/)
- [Prettier](https://prettier.io/)
