# 🔒 代码质量门禁系统

本项目配置了完整的代码质量门禁系统，包括 **本地 Pre-commit Hooks** 和 **GitHub Actions CI/CD 门禁**。

## 🚀 快速配置

### 1. 安装依赖

```bash
npm install
```

这将自动安装 husky hooks（通过 `prepare` 脚本）。

### 2. 配置环境变量（可选）

```bash
cp .env.example .env.local
# 编辑 .env.local，添加需要的 API keys
```

---

## 🏠 本地门禁 (Pre-commit Hooks)

### 提交代码时自动检查

当你运行 `git commit` 时，会自动执行：

```
🔍 Running pre-commit checks...

1️⃣ Running ESLint...
✅ ESLint passed

2️⃣ Running TypeScript check...
✅ TypeScript check passed

3️⃣ Checking code formatting...
✅ Code formatting passed

4️⃣ Checking for test files...
⚠️ No test file found for: src/new-feature.ts (warning only)

5️⃣ Checking for secrets...
✅ No obvious secrets found

═══════════════════════════════════════════════════════════════
✅ All pre-commit checks passed!
```

### 推送代码时自动检查

当你运行 `git push` 时，会自动执行：

```
🔍 Running pre-push checks...

1️⃣ Checking branch name...
✅ Branch name is valid

2️⃣ Checking branch protection...
✅ Not pushing to protected branch

3️⃣ Running full test suite...
✅ All tests passed

4️⃣ Running production build...
✅ Build successful

5️⃣ Checking for uncommitted changes...

6️⃣ Checking commit history...
✅ 3 commit(s) to push

═══════════════════════════════════════════════════════════════
✅ All pre-push checks passed!
🚀 Ready to push to remote
```

### 提交消息规范

提交消息必须遵循 **Conventional Commits** 格式：

```bash
# ✅ 正确的提交消息
git commit -m "feat: add user authentication"
git commit -m "fix(api): resolve null pointer exception"
git commit -m "docs: update API documentation"

# ❌ 错误的提交消息
git commit -m "update code"                    # 缺少 type
git commit -m "feat:"                          # 缺少描述
git commit -m "Feature: Add auth"              # type 不是小写
```

**支持的类型：**

| 类型 | 用途 | 示例 |
|------|------|------|
| `feat` | 新功能 | `feat: add dark mode` |
| `fix` | Bug 修复 | `fix: resolve login error` |
| `docs` | 文档更新 | `docs: update README` |
| `style` | 代码格式 | `style: fix indentation` |
| `refactor` | 重构 | `refactor: simplify logic` |
| `test` | 测试相关 | `test: add login tests` |
| `chore` | 构建/工具 | `chore: update deps` |
| `ci` | CI/CD 配置 | `ci: add github actions` |
| `build` | 构建系统 | `build: update webpack` |
| `perf` | 性能优化 | `perf: optimize query` |

---

## 🌐 GitHub Actions 门禁

### PR 创建时自动检查

当创建或更新 Pull Request 时，GitHub Actions 会自动运行：

```
🔒 Merge Gate

Stage 1: ⚡ Quick Checks
  • [skip ci] 检查
  • 提交消息格式检查

Stage 2: 🔍 Code Quality
  • ESLint (0 warnings)
  • Prettier 格式检查
  • TypeScript 类型检查

Stage 3: 🧪 Test Gate
  • 单元测试全部通过
  • 覆盖率 ≥ 80%

Stage 4: 🔒 Security Gate
  • npm audit (no vulnerabilities)
  • Secret 扫描

Stage 5: 🚦 Final Gate
  • 汇总所有检查结果
  • 更新 PR 标签
```

### 分支保护规则

配置完成后：

- ✅ PR 必须通过所有门禁检查才能合并
- ✅ 直接推送到 `main` 分支会被阻止
- ✅ 门禁失败会在 PR 中显示红色 ❌

---

## 🔧 常用命令

### 代码格式化

```bash
# 检查格式
npm run format

# 自动修复格式
npm run format:fix
```

### ESLint

```bash
# 检查代码
npm run lint

# 自动修复问题
npm run lint:fix
```

### 测试

```bash
# 运行测试
npm test

# 运行测试并生成覆盖率报告
npm run test:coverage
```

### 本地门禁调试

```bash
# 绕过 pre-commit hooks（不推荐）
git commit --no-verify -m "your message"

# 绕过 pre-push hooks（不推荐）
git push --no-verify
```

---

## 📋 配置清单

### 首次配置项目

- [ ] 运行 `npm install` 安装依赖
- [ ] 确认 `.husky/` 目录已创建
- [ ] 提交一个测试 commit，验证 hooks 工作
- [ ] 配置 GitHub 分支保护规则

### 配置 GitHub 分支保护

1. 进入 **Settings → Branches**
2. 添加规则：
   - **Branch name pattern**: `main`
   - ✅ Require a pull request before merging
   - ✅ Require status checks to pass
   - ✅ Require branches to be up to date
   - **Status checks**: 搜索并添加所有 `🔍`, `🧪`, `🔒`, `🚦` 检查
   - ✅ Include administrators

---

## 🐛 故障排除

### Pre-commit hook 不执行

```bash
# 检查 husky 是否安装
ls -la .husky/

# 重新安装 hooks
npm run prepare

# 手动设置 hooks
node scripts/setup-hooks.js
```

### 提交被阻止

```bash
# ESLint 错误
npm run lint:fix

# 格式问题
npm run format:fix

# TypeScript 错误
# 查看错误信息并修复
```

### GitHub Actions 未运行

1. 确认文件路径: `.github/workflows/gate-check.yml`
2. 检查 Actions 是否启用: Settings → Actions → General
3. 检查 workflow 语法是否正确

---

## 📚 参考文档

- [完整门禁配置指南](./merge-gate-setup.md)
- [GitHub 集成指南](./github-integration.md)
- [Conventional Commits](https://www.conventionalcommits.org/)
- [Husky Documentation](https://typicode.github.io/husky/)

---

**注意**：门禁系统旨在保证代码质量，请在提交前确保代码符合规范。如遇问题，请联系团队。
