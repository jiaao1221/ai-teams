# AI Teams

AI 驱动的软件开发工作流平台。通过多阶段流水线（需求 → UI 设计 → 架构 → 开发 → 交付），每个阶段由 AI Agent 执行，关键节点设人工门禁审批。

## 项目基本要求 (强制)

### 文档维护要求

**任何文件修改或代码提交，都必须在 `FEATURES.md` 中体现。**

修改时必须：
1. 更新 `FEATURES.md` 顶部的**最后更新日期**
2. 在文档末尾的**修改记录表**中添加新行（日期、提交哈希、修改内容）
3. 更新对应的**特性章节**（新功能添加说明，修改更新描述）

### 开发流程要求 (TDD)

**每次开发必须遵循「计划 → TDD → 测试 → 文档 → 提交」流程。**

```
创建计划 → TDD开发 → 全量测试 → 更新文档 → 提交代码
  (Plan)  (Red-Green)  (Test)   (FEATURES)   (Commit)
```

**各阶段要求**：

| 阶段 | 要求 | 验证方式 |
|------|------|----------|
| **计划** | 先写计划文档，明确实现步骤 | 计划文件创建 |
| **TDD** | 严格执行 RED-GREEN-REFACTOR | 测试先行，覆盖核心逻辑 |
| **测试** | 跑完全量测试且通过 | `npm test` 全部通过 |
| **文档** | 同步更新 FEATURES.md | 日期、记录表、特性章节 |
| **提交** | 代码+文档一起提交 | commit 信息规范 |

**禁止行为**：
- ❌ 不写计划直接编码
- ❌ 跳过测试直接提交
- ❌ 测试失败就提交
- ❌ 不更新文档就提交

**流程**: 计划 → TDD开发 → 全量测试通过 → 更新文档 → 提交代码

### 代码质量原则

**代码必须简单、优雅、利于理解，遵循第一性原理和奥卡姆剃刀原理。**

**核心原则**:
- **第一性原理** - 从问题本质出发，不盲目套用模式
- **奥卡姆剃刀** - 如无必要勿增实体，优先简单直接的实现

**代码评审要求**:
- ✅ 每次提交前必须进行代码评审
- ✅ 检查代码是否直观易懂
- ✅ 检查是否有更简单直接的实现方式
- ✅ 检查是否删除了冗余代码

**质量标准**:
```
简单 > 复杂
直接 > 间接
清晰 > 巧妙
删除 > 添加
```

---

## 技术栈

- **框架**: Next.js 16 (App Router, Turbopack) + React 19
- **语言**: TypeScript (strict)
- **数据库**: SQLite (better-sqlite3) + Drizzle ORM
- **样式**: Tailwind CSS 4 + CSS 变量主题
- **测试**: Vitest (unit/integration), Playwright (e2e)
- **LLM**: Anthropic SDK (claude-sonnet-4-6), OpenAI, Google GenAI
- **UI 组件**: @xyflow/react (workflow canvas), react-markdown

## 常用命令

```bash
npm run dev          # 启动开发服务器 (localhost:3000)
npm run build        # 生产构建 (会做类型检查)
npm test             # 运行所有 vitest 测试
npx vitest run tests/orchestrator/  # 运行指定目录测试
npm run db:generate  # 生成 Drizzle 迁移
npm run db:migrate   # 执行迁移
```

## 项目结构

```
src/
├── app/                          # Next.js App Router
│   ├── api/
│   │   ├── projects/[id]/        # 项目 CRUD + 产出物
│   │   │   └── artifacts/[artifactId]/
│   │   └── workflows/[id]/       # 工作流执行
│   │       ├── chat/             # 头脑风暴聊天
│   │       ├── gates/[gateId]/   # 门禁审批 (approve/reject)
│   │       ├── run/              # 启动工作流
│   │       ├── stop/             # 终止工作流
│   │       └── events/stream     # SSE 事件流
│   ├── project/[id]/page.tsx     # 项目详情页 (核心 UI)
│   └── docs/                     # 文档页
├── components/workflow/          # 工作流 UI 组件
│   ├── canvas.tsx                # 流程图 (@xyflow)
│   ├── chat-panel.tsx            # 聊天面板
│   ├── gate-approval-modal.tsx   # 门禁审批弹窗 + ArtifactPreview
│   └── phase-sidebar.tsx         # 阶段/门禁/产出物侧边栏
├── lib/
│   ├── db/
│   │   ├── schema.ts             # Drizzle 表定义 (SQLite)
│   │   └── repositories/         # 数据访问层 (每表一个 class)
│   ├── orchestrator/
│   │   ├── runner.ts             # 工作流执行引擎 (start/resume)
│   │   ├── gate-evaluator.ts     # 门禁评估 (结构检查 + LLM 评分)
│   │   ├── brainstorm-chat.ts    # 头脑风暴聊天服务
│   │   ├── human-loop.ts         # 人工审批状态管理
│   │   └── types.ts              # WorkflowPhase, PHASE_ORDER 等
│   ├── llm/                      # LLM 提供者抽象
│   └── shared/
│       ├── v1-phases.ts          # V1 阶段配置
│       └── doc-templates.ts      # 设计文档模板
├── hooks/use-sse.ts              # SSE 事件订阅 hook
drizzle/                          # SQL 迁移文件
tests/                            # 测试 (镜像 src/ 结构)
data/                             # SQLite 数据库文件 (gitignored)
```

## 核心工作流

### 阶段流水线

`brainstorming` → `ui_design` → `planning` → `detailed_design` → `implementing` → `security_audit` → `finishing` → `delivery` → `operations` → `iteration`

### 人工门禁

`brainstorming→ui_design` 和 `ui_design→planning` 两个门禁**强制要求人工审批** (`HUMAN_REQUIRED_GATES` in `runner.ts`)。其他门禁根据评估结果自动通过或暂停。

### 门禁评估 (`gate-evaluator.ts`)

每个门禁执行三项检查，结果都会返回给前端：
1. **结构验证** — 正则匹配必需的文档章节/格式
2. **LLM 评分** — AI 按维度打分 (1-5)，需达到阈值 (通常 3.0)
3. **测试执行** — 仅 `implementing→finishing` 等后期门禁

### 暂停/恢复机制

工作流通过 DB 状态 (`paused`/`running`) 实现暂停恢复，**不使用长驻 Promise**。Runner 在每个阶段间检查状态，遇到非 `running` 自动退出。API 路由从 DB 加载状态后调用 `runner.resumeAfterGateDecision()` 继续。

## 开发规范

### Next.js 16 注意事项

**这不是你熟悉的 Next.js**。API 和约定可能与训练数据不同。修改前先读 `node_modules/next/dist/docs/` 中的相关指南。

- Route handler 的 `params` 是 `Promise`，必须 `await`: `const { id } = await params;`
- 使用 `export const runtime = "nodejs"` 声明 Node.js 运行时

### 数据库

- Schema 在 `src/lib/db/schema.ts`，修改后运行 `npm run db:generate` 生成迁移
- 每张表对应一个 Repository class，放在 `src/lib/db/repositories/`
- 类型枚举 (phase, artifact type, status) 定义在 schema 中，修改时需同步更新 Repository 方法签名

### 类型一致性

修改 `WorkflowPhase`、artifact type 等枚举时，需同步更新：
- `src/lib/orchestrator/types.ts` (PHASE_ORDER, PHASE_TRANSITIONS)
- `src/lib/orchestrator/runner.ts` (PHASE_ARTIFACT_TYPE, PHASE_LABELS)
- `src/lib/shared/v1-phases.ts` (V1_PHASES, V1_GATE_CONFIGS)
- `src/lib/db/schema.ts` (表定义)
- `src/lib/db/repositories/artifact.ts` (type union)
- `src/lib/db/repositories/project.ts` (phase union)
- `src/components/workflow/canvas.tsx` (PHASES, PHASE_LABELS)
- `src/components/workflow/phase-sidebar.tsx` (PHASES)
- `src/lib/orchestrator/gate-evaluator.ts` (GATE_SPECS)

### 前端

- 所有颜色使用 CSS 变量 (`var(--accent)`, `var(--surface-0)` 等)，定义在 `globals.css`
- 门禁和阶段的中文标签维护在各组件的 `PHASE_LABELS` 常量中
- 产出物渲染: markdown 用 `react-markdown` + `.prose-sm` 样式，HTML 用 `<iframe srcDoc>`
- 无 `@testing-library/react`，前端验证靠 `npm run build` + 手动测试

### 测试

- 用 Vitest，测试文件在 `tests/` 目录，结构镜像 `src/`
- `vitest.config.ts` 排除了 `node_modules` 和 `e2e`
- `.claude/worktrees/` 中的旧测试文件会被 vitest 扫到并失败，属于正常现象 (已在 `.claudeignore` 排除)

### 验证清单

提交前确认：
1. `npm run build` 通过 (含类型检查)
2. `npx vitest run tests/` 通过 (忽略 `.claude/worktrees/` 中的失败)
