# AI Teams - 项目特性说明文档

本文档记录 AI Teams 项目的所有核心功能特性及其对应的代码实现。

**最后更新**: 2026-03-25

---

## 项目开发规范 (必需)

### 1. 文档维护要求

> **⚠️ 基本要求**: 任何文件修改或代码提交，都必须在本文档中体现。

**修改时必须更新**：
1. **最后更新日期** - 修改文档顶部的日期
2. **修改记录表** - 在文档末尾的修改记录表格中添加新行
3. **对应特性章节** - 新功能添加说明，修改更新描述

### 2. 开发流程要求 (TDD)

> **⚠️ 基本要求**: 每次开发必须遵循「计划 → TDD → 测试 → 提交」流程。

**标准开发流程**：

```
┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
│  创建计划  │ → │ TDD开发  │ → │ 全量测试  │ → │ 更新文档  │ → │ 提交代码  │
│ (Plan)  │    │(Red-Green)│   │ (Test)  │    │(FEATURES)│    │ (Commit)│
└─────────┘    └─────────┘    └─────────┘    └─────────┘    └─────────┘
```

**各阶段要求**：

| 阶段 | 要求 | 检查点 |
|------|------|--------|
| **计划** | 先写计划文档，明确实现步骤 | 计划文件创建 |
| **TDD** | 严格执行 RED-GREEN-REFACTOR | 测试先行，覆盖核心逻辑 |
| **测试** | 跑完全量测试且通过 | `npm test` 无失败 |
| **文档** | 更新 FEATURES.md | 日期、记录表、特性章节 |
| **提交** | 代码+文档一起提交 | commit 信息规范 |

**禁止行为**：
- ❌ 不写计划直接编码
- ❌ 跳过测试直接提交
- ❌ 测试失败就提交
- ❌ 不更新文档就提交

**未遵循流程的提交视为不完整**。

### 3. 代码质量原则

> **⚠️ 基本要求**: 代码必须简单、优雅、利于理解，遵循第一性原理和奥卡姆剃刀原理。

**第一性原理**:
- 理解问题的本质，从根本出发设计解决方案
- 不盲目套用模式，避免过度工程
- 问"为什么要这样做"，而不是"怎样套用现成方案"

**奥卡姆剃刀原理**:
- 如无必要，勿增实体
- 优先选择简单直接的实现
- 删除冗余代码和抽象，而非添加

**代码评审要求**:
- ✅ 每次代码提交前必须进行代码评审
- ✅ 检查代码是否易于理解（命名清晰、逻辑直观）
- ✅ 检查是否有更简单直接的实现方式
- ✅ 检查是否删除了冗余代码而非添加
- ✅ 检查是否符合项目现有模式和约定

**质量标准**:
```
简单 > 复杂
直接 > 间接
清晰 > 巧妙
删除 > 添加
```

**提交前检查清单**:
- [ ] 代码是否直观易懂？
- [ ] 是否有不必要的抽象或层？
- [ ] 能否用更少代码实现同样功能？
- [ ] 命名是否清晰表达了意图？
- [ ] 是否遵循了项目的简单性原则？

---

## 目录

1. [核心工作流系统](#1-核心工作流系统)
2. [阶段流水线](#2-阶段流水线)
3. [门禁系统](#3-门禁系统)
4. [代码提交系统](#4-代码提交系统)
5. [TDD 执行引擎](#5-tdd-执行引擎)
6. [并行开发支持](#6-并行开发支持)
7. [LLM 集成](#7-llm-集成)
8. [数据持久化](#8-数据持久化)
9. [前端界面](#9-前端界面)
10. [测试体系](#10-测试体系)

---

## 1. 核心工作流系统

### 1.1 工作流引擎
**描述**: 管理工作流状态机和阶段流转的核心引擎

**关键文件**:
- `src/lib/orchestrator/engine.ts` - 工作流引擎核心
- `src/lib/orchestrator/runner.ts` - 工作流运行器 (1000+ 行，包含完整的阶段执行逻辑)
- `src/lib/orchestrator/types.ts` - 工作流类型定义

**主要功能**:
- 10 阶段流水线管理
- 状态机驱动 (idle/running/paused/completed/failed)
- 暂停/恢复机制
- 事件发射与订阅

### 1.2 任务管理
**描述**: 任务创建、分配和状态追踪

**关键文件**:
- `src/lib/db/repositories/task.ts` - 任务数据访问
- `src/lib/orchestrator/planner.ts` - 任务规划器 (解析计划、构建依赖图)

---

## 2. 阶段流水线

### 2.1 10 阶段工作流
**描述**: 完整的软件开发生命周期流水线

| 阶段 | 中文名称 | 产出物类型 | 人工门禁 |
|------|----------|------------|----------|
| brainstorming | 头脑风暴/需求规格 | spec | ✅ 强制 |
| ui_design | UI 设计 | ui_design | ✅ 强制 |
| planning | 架构设计 | plan | ❌ 自动 |
| detailed_design | 详细设计 | plan | ❌ 自动 |
| implementing | 开发实现 | code | ❌ 自动 |
| security_audit | 安全审计 | review | ❌ 自动 |
| finishing | 集成验证 | report | ❌ 自动 |
| delivery | 交付部署 | report | ❌ 自动 |
| operations | 持续运营 | report | ❌ 自动 |
| iteration | 版本迭代 | spec | ❌ 自动 |

**关键文件**:
- `src/lib/shared/v1-phases.ts` - V1 阶段配置
- `src/lib/orchestrator/types.ts` - PHASE_ORDER, PHASE_TRANSITIONS
- `src/lib/orchestrator/runner.ts` - PHASE_ARTIFACT_TYPE, PHASE_TASK_DESCRIPTION, PHASE_LABELS

### 2.2 头脑风暴聊天
**描述**: 项目启动前的需求澄清对话

**关键文件**:
- `src/lib/orchestrator/brainstorm-chat.ts` - 聊天服务
- `src/app/api/workflows/[id]/chat/route.ts` - 聊天 API
- `src/app/api/workflows/[id]/chat/generate/route.ts` - AI 生成规格
- `src/components/workflow/chat-panel.tsx` - 聊天 UI

---

## 3. 门禁系统

### 3.1 门禁评估器
**描述**: 阶段间转换的质量门禁检查

**关键文件**:
- `src/lib/orchestrator/gate-evaluator.ts` - 门禁评估核心 (400+ 行)

**评估维度**:
1. **结构验证**: 正则匹配必需章节/格式
2. **LLM 评分**: AI 多维度打分 (1-5)，阈值通常 3.0
3. **测试执行**: 后期门禁执行实际测试

**GATE_SPECS 配置**:
- `brainstorming->ui_design`: 8个模板章节检查 + 用户故事验证
- `ui_design->planning`: HTML/CSS 结构检查
- `planning->detailed_design`: 架构/API/数据模型检查
- `planning->implementing`: 文件结构/任务分解检查
- `implementing->finishing`: 测试执行 + 代码覆盖率 (≥70%)
- `detailed_design->implementing`: HLD/LLD/SR-AR 检查
- `security_audit->finishing`: 安全扫描检查
- `finishing->delivery`: Docker/部署/冒烟测试检查
- `delivery->operations`: 监控/告警配置检查

### 3.2 人工审批流程
**描述**: 关键门禁的人工审核机制

**关键文件**:
- `src/lib/orchestrator/human-loop.ts` - 人工审批状态管理
- `src/components/workflow/gate-approval-modal.tsx` - 审批弹窗 UI
- `src/app/api/workflows/[id]/gates/[gateId]/approve/route.ts` - 通过 API
- `src/app/api/workflows/[id]/gates/[gateId]/reject/route.ts` - 拒绝 API

**强制人工门禁** (runner.ts:398-401):
- `brainstorming->ui_design`
- `ui_design->planning`

### 3.3 门禁相关数据库表
- `gates` - 门禁状态、评估结果、人工决策

---

## 4. 代码提交系统

### 4.1 提交协调器
**描述**: PR 创建、CI 监控、自动修复的中央协调器

**关键文件**:
- `src/lib/gates/submission-coordinator.ts` - 协调器核心

**功能**:
- PR 创建与追踪
- CI 状态监控
- 失败自动分发修复任务
- 人工审批升级

### 4.2 Git 提供商集成
**描述**: GitHub/GitLab API 封装

**关键文件**:
- `src/lib/gates/git-provider.ts` - 提供商接口
- `src/lib/gates/github-provider.ts` - GitHub 实现
- `src/app/api/webhooks/github/route.ts` - GitHub Webhook 处理

### 4.3 代码提交数据库表
- `git_providers` - Git 提供商配置
- `pull_requests` - PR 状态追踪 (12 种状态)
- `pr_changes` - PR 文件变更
- `pr_approvals` - 审批记录
- `ci_failures` - CI 失败记录
- `fix_attempts` - 修复尝试记录
- `agent_activities` - Agent 活动日志
- `coordinator_tasks` - 协调器任务

### 4.4 预提交检查
**描述**: 提交前的自动化检查

**关键文件**:
- `src/lib/gates/pre-commit-checks.ts` - 检查逻辑
- `src/lib/gates/code-structure-checker.ts` - 代码结构检查
- `src/lib/gates/static-analysis-runner.ts` - 静态分析

---

## 5. TDD 执行引擎

### 5.1 TDD Runner
**描述**: 严格执行 RED-GREEN-REFACTOR 循环

**关键文件**:
- `src/lib/orchestrator/tdd-runner.ts` - TDD 执行核心

**执行流程**:
1. RED: 先写测试，测试必须失败
2. GREEN: 写最小实现让测试通过
3. REFACTOR: 重构代码保持测试通过

**强制检查**:
- 必须先写测试文件，再写实现文件
- 第一次测试运行必须失败 (RED 阶段验证)
- 重构过程中测试必须保持通过

### 5.2 任务规划器
**描述**: 解析计划输出，构建任务依赖图

**关键文件**:
- `src/lib/orchestrator/planner.ts` - 任务规划器

**功能**:
- 支持 JSON/Markdown 格式解析
- 自动推断文件路径
- 循环依赖检测
- 任务粒度验证

---

## 6. 并行开发支持

### 6.1 Git Worktree 管理
**描述**: 多 Agent 隔离开发环境

**关键文件**:
- `src/lib/gates/git-worktree-manager.ts` - Worktree 管理器
- `src/lib/gates/git-command-runner.ts` - Git 命令执行
- `src/lib/gates/file-lock-manager.ts` - 文件锁管理

### 6.2 冲突检测与解决
**描述**: 并行开发的冲突自动检测和解决

**关键文件**:
- `src/lib/gates/parallel-development.ts` - 冲突检测器
- `src/lib/gates/smart-conflict-resolver.ts` - 智能冲突解决

**功能**:
- 文件级冲突检测
- 依赖冲突检测
- 自动合并 (Fast-forward / Three-way)
- 复杂冲突升级人工

### 6.3 Agent 沙箱
**描述**: 安全执行环境

**关键文件**:
- `src/lib/gates/agent-sandbox.ts` - 沙箱实现

**实现**:
- `DockerSandbox` - Docker 容器隔离
- `NodeSandbox` - Node.js vm2 (预留)
- `FirecrackerSandbox` - MicroVM (预留)

**安全特性**:
- 危险命令拦截 (rm -rf /, sudo, 网络攻击等)
- 资源限制 (内存/CPU/超时)
- 允许命令白名单

### 6.4 并行开发数据库表
- `parallel_dev_tasks` - 并行开发任务

---

## 7. LLM 集成

### 7.1 多提供商支持
**描述**: 支持多种 LLM 提供商

**关键文件**:
- `src/lib/llm/types.ts` - LLM 类型定义
- `src/lib/llm/anthropic.ts` - Anthropic Claude
- `src/lib/llm/openai.ts` - OpenAI GPT
- `src/lib/llm/google.ts` - Google Gemini
- `src/lib/llm/ollama.ts` - Ollama 本地模型
- `src/lib/llm/gateway.ts` - 网关路由

### 7.2 Agent 运行时
**描述**: Agent 执行环境和工具调用

**关键文件**:
- `src/lib/agents/runtime.ts` - Agent 运行时
- `src/lib/agents/tools/index.ts` - 工具注册
- `src/lib/agents/worker.ts` - Agent 工作进程

**可用工具**:
- `file_read` - 读取文件
- `file_write` - 写入文件
- `shell` - 执行命令
- `git` - Git 操作
- `http_client` - HTTP 请求
- `web_search` - 网络搜索
- `kb_query` - 知识库查询
- `diagram` - 生成图表
- `browser` - 浏览器操作
- `image_generate` - 图片生成
- `database` - 数据库操作
- `package_manager` - 包管理
- `design_token` - 设计令牌

---

## 8. 数据持久化

### 8.1 数据库架构
**描述**: SQLite + Drizzle ORM

**关键文件**:
- `src/lib/db/schema.ts` - 表定义 (313 行)
- `src/lib/db/index.ts` - 数据库连接
- `src/lib/db/migrate.ts` - 迁移执行

**数据库表** (共 18 张表):

**核心表**:
- `projects` - 项目信息
- `workflows` - 工作流状态
- `workflow_nodes` - 工作流节点
- `workflow_edges` - 工作流边
- `agents` - Agent 定义
- `tasks` - 任务
- `artifacts` - 产出物
- `gates` - 门禁
- `workflow_runs` - 工作流运行记录
- `messages` - 消息记录
- `workflow_events` - 工作流事件

**知识库表**:
- `knowledge_base` - 知识库条目

**代码提交表**:
- `git_providers` - Git 提供商
- `pull_requests` - PR
- `pr_changes` - PR 变更
- `pr_approvals` - 审批
- `ci_failures` - CI 失败
- `fix_attempts` - 修复尝试
- `agent_activities` - Agent 活动
- `coordinator_tasks` - 协调任务

**并行开发表**:
- `parallel_dev_tasks` - 并行任务

**大文件支持**:
- `artifact_chunks` - 产出物分块

### 8.2 分块存储
**描述**: 大文件分块存储支持

**关键文件**:
- `src/lib/orchestrator/artifact-chunk.ts` - 分块逻辑
- `src/lib/db/repositories/artifact.ts` - 分块仓库方法

**触发阈值**: 64KB

---

## 9. 前端界面

### 9.1 技术栈
- Next.js 16 (App Router, Turbopack)
- React 19
- TypeScript (strict)
- Tailwind CSS 4 + CSS 变量主题
- @xyflow/react - 流程图画布

### 9.2 核心页面
**关键文件**:
- `src/app/page.tsx` - 首页/项目列表
- `src/app/project/[id]/page.tsx` - 项目详情页
- `src/app/teams/page.tsx` - 团队调度页
- `src/app/docs/page.tsx` - 文档页

### 9.3 工作流组件
**关键文件**:
- `src/components/workflow/canvas.tsx` - 流程图画布
- `src/components/workflow/phase-sidebar.tsx` - 阶段侧边栏
- `src/components/workflow/chat-panel.tsx` - 聊天面板
- `src/components/workflow/gate-approval-modal.tsx` - 门禁审批弹窗
- `src/components/workflow/parallel-dev-panel.tsx` - 并行开发面板
- `src/components/workflow/agent-panel.tsx` - Agent 面板

### 9.4 节点组件
**关键文件**:
- `src/components/workflow/nodes/phase-node.tsx` - 阶段节点
- `src/components/workflow/nodes/gate-node.tsx` - 门禁节点

### 9.5 API 路由
**关键文件**:
- `src/app/api/projects/route.ts` - 项目 CRUD
- `src/app/api/workflows/[id]/run/route.ts` - 启动工作流
- `src/app/api/workflows/[id]/stop/route.ts` - 停止工作流
- `src/app/api/workflows/[id]/gates/route.ts` - 门禁列表
- `src/app/api/workflows/[id]/events/stream/route.ts` - SSE 事件流
- `src/app/api/projects/[id]/artifacts/route.ts` - 产出物 CRUD

---

## 10. 测试体系

### 10.1 测试框架
- **单元/集成测试**: Vitest
- **E2E 测试**: Playwright

### 10.2 测试目录结构
```
tests/
├── lib/
│   ├── db/           # 数据库测试
│   ├── agents/       # Agent 测试
│   ├── llm/          # LLM 测试
│   ├── orchestrator/ # 编排器测试
│   └── sandbox/      # 沙箱测试
├── orchestrator/     # 核心编排器测试
├── gates/            # 门禁系统测试
├── teams/            # 团队调度测试
├── agents/           # Agent 测试
├── tools/            # 工具测试
├── api/              # API 测试
├── integration/      # 集成测试
├── delivery/         # 交付测试
├── operations/       # 运维测试
└── knowledge-base/   # 知识库测试
```

### 10.3 关键测试文件 (按模块)

**核心工作流测试**:
- `tests/orchestrator/engine.test.ts`
- `tests/orchestrator/runner-integration.test.ts`
- `tests/orchestrator/runner-human-loop.test.ts`

**门禁系统测试**:
- `tests/orchestrator/gate-evaluator.test.ts`
- `tests/orchestrator/gates.test.ts`

**TDD 测试**:
- `tests/orchestrator/tdd-runner.test.ts`
- `tests/orchestrator/planner.test.ts`

**代码提交测试**:
- `tests/gates/submission-coordinator.test.ts`
- `tests/gates/github-provider.test.ts`
- `tests/gates/pre-commit-hook.test.ts`
- `tests/gates/agent-auto-fix.test.ts`

**并行开发测试**:
- `tests/gates/parallel-development.test.ts`
- `tests/gates/git-worktree-manager.test.ts`
- `tests/gates/git-command-runner.test.ts`
- `tests/gates/file-lock-manager.test.ts`
- `tests/gates/agent-sandbox.test.ts`
- `tests/gates/smart-conflict-resolver.test.ts`

**Webhook 测试**:
- `tests/gates/github-webhook-handler.test.ts`
- `tests/api/webhooks/github.test.ts`

**产出物处理测试**:
- `tests/orchestrator/artifact-chunk.test.ts`
- `tests/orchestrator/binary-file-handler.test.ts`

---

## 11. 文档模板

### 11.1 设计文档模板
**关键文件**:
- `src/lib/shared/doc-templates.ts` - 架构文档、详细设计文档模板

**模板内容**:
- ARCHITECTURE_DOC_TEMPLATE - 8 个章节
- DETAILED_DESIGN_DOC_TEMPLATE - 7 个章节
- DESIGN_DOC_SECTIONS - 8 个必需章节定义

---

## 12. 环境变量配置

**关键配置项**:
```bash
# LLM
ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN
ANTHROPIC_MODEL (默认: kimi-k2.5)
OPENAI_API_KEY
GOOGLE_API_KEY

# 数据库
DATABASE_URL (默认: ./data/ai-teams.db)

# 功能开关
ENABLE_PARALLEL_DEV (默认: false)
```

---

## 13. 命令脚本

**package.json scripts**:
- `npm run dev` - 启动开发服务器
- `npm run build` - 生产构建
- `npm test` - 运行所有测试
- `npm run db:generate` - 生成迁移
- `npm run db:migrate` - 执行迁移

---

## 修改记录

| 日期 | 提交 | 修改内容 |
|------|------|----------|
| 2026-03-25 | - | fix: 修复 TypeScript 类型安全问题，修复构建错误，所有 824 个测试通过 |
| 2026-03-25 | f72bae7 | fix: 修复测试失败并完善 GitHub Webhook Handler，所有 824 个测试通过 |
| 2026-03-25 | d82da24 | feat: 新增产出物分块存储、自动合并服务、代码结构检查、静态分析、GitHub Webhook 优化 |
| 2026-03-25 | - | docs: 创建 FEATURES.md 特性说明文档，添加项目开发规范（文档维护、TDD流程、代码质量原则） |
| 2026-03-25 | 13d5dde | feat(gates): implement SmartConflictResolver via TDD (Phase 8.3) |
| 2026-03-25 | 4d943b0 | feat(gates): implement AgentSandbox via TDD (Phase 8.2) |
| 2026-03-25 | dffc1c4 | feat(gates): implement GitHubWebhookHandler via TDD (Phase 8.1) |
| 2026-03-25 | 6c200d7 | feat(gates): implement FileLockManager via TDD (Phase 7.3) |
| 2026-03-25 | 42e29d0 | feat(gates): implement GitCommandRunner via TDD (Phase 7.2) |
| 2026-03-25 | 6ea1696 | feat(gates): implement Git Worktree Manager with real git isolation (TDD) |
| 2026-03-25 | 8653041 | feat(orchestrator): integrate code submission with workflow runner (TDD) |
| 2026-03-25 | 1f43efd | feat(gates): implement Submission Coordinator (TDD) |
| 2026-03-25 | 1f405ed | feat(gates): implement GitHub Provider integration (TDD) |
| 2026-03-25 | 4c7dc17 | feat(db): implement persistent storage for code submission system (TDD) |

---

## 文件统计

| 类别 | 文件数 | 说明 |
|------|--------|------|
| 核心编排器 | 15+ | runner, engine, gate-evaluator, planner, tdd-runner 等 |
| 门禁系统 | 16+ | submission-coordinator, git-provider, agent-sandbox 等 |
| API 路由 | 22+ | REST API 端点 |
| 前端组件 | 10+ | React 组件 |
| 数据库仓库 | 12+ | Repository 类 |
| 测试文件 | 80+ | Vitest 测试 |
| 总 TypeScript 文件 | 200+ | 完整项目 |

---

*本文档由 AI 自动生成，请随代码变更同步更新*
