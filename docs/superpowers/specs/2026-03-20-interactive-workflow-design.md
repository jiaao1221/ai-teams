# 交互式工作流增强 — 产品设计文档

## 概述

对 AI Teams 平台的工作流引擎进行四项核心增强：(1) 头脑风暴阶段改为聊天式用户交互；(2) 门禁阶段引入强制用户审批；(3) 固定设计文档模板并形式化校验；(4) 全站切换为浅色主题。采用暂停-恢复式架构，在现有工作流引擎基础上扩展。

---

## 1. 聊天式头脑风暴

### 1.1 行为描述

当前：brainstorming 阶段由 ReActAgent 自动生成 spec，无用户交互。

改为：工作流引擎在 brainstorming 阶段进入 `paused` 状态，前端显示聊天界面。AI（使用 product_manager 角色）逐个向用户提问，收集需求信息。用户与 AI 反复对话，直到双方协商认为信息足够后，触发设计文档生成。

### 1.2 工作流引擎改造

- `WorkflowRunner.run()` 在 brainstorming 阶段不再调用 ReActAgent
- 改为将工作流状态设为 `paused`，发出 `brainstorm_chat_started` 事件
- 引擎挂起，等待外部信号（生成文档 API）恢复

### 1.3 Chat API

#### 消息存储

现有 `messages` 表要求 `agentId` (NOT NULL) 和 `runId` (NOT NULL) 外键。brainstorming 聊天发生在工作流暂停期间，没有活跃的 agent。处理方式：

- 工作流启动时，在进入 brainstorming 暂停前，先创建一条 `runId`（`WorkflowRunRepository.create()`）并创建一条角色为 `product_manager` 的合成 agent 记录（`name: "产品经理 (聊天)"`）
- 聊天消息使用该 `runId` 和合成 `agentId` 存入 `messages` 表
- 这样聊天记录自然绑定在 workflow run 上，数据模型一致

#### API 端点

新增 `POST /api/workflows/[id]/chat`:

- 请求 body: `{ message: string }`
- 后端从 DB 加载对话历史（按 `runId` 查 `messages` 表），附加用户消息，调用 LLM（product_manager system prompt），返回 AI 回复
- 同时将用户消息和 AI 回复存入 `messages` 表（使用预创建的 `runId` 和 `agentId`）
- LLM system prompt 引导 AI 一次只问一个问题，聚焦于模板所需信息

新增 `GET /api/workflows/[id]/chat`:

- 返回当前对话历史（按 `runId` 查 `messages` 表）

### 1.4 完成触发（双方协商）

- AI 在判断信息足够时，回复中包含特殊标记 `[READY_TO_GENERATE]`
- 前端检测到该标记后，显示醒目的"生成设计文档"按钮
- 用户也可以在聊天界面上方随时点击"生成设计文档"按钮手动触发
- 触发调用 `POST /api/workflows/[id]/chat/generate`：
  - 后端用对话历史 + 固定模板（见 Section 2）调用 LLM 生成设计文档
  - 文档存为 artifact（type: `spec`）
  - 工作流状态恢复为 `running`，进入 planning 阶段的门禁评估

### 1.5 前端聊天组件

- 项目页面 tab 栏新增 `chat` tab（与 canvas / artifacts / monitor 并列）
- brainstorming 阶段工作流启动后自动切换到 chat tab
- 消息气泡式布局：AI 消息左对齐（teal 头像），用户消息右对齐
- 底部固定输入框 + 发送按钮
- 顶部常驻"生成设计文档"按钮（灰色），AI 发出 `[READY_TO_GENERATE]` 后变为高亮 teal
- 前端 SSE 连接条件需从 `workflowStatus === "running"` 扩展为 `workflowStatus === "running" || workflowStatus === "paused"`，以接收 `brainstorm_chat_started` 和 `gate_waiting_human` 事件（同步修改 `src/hooks/use-sse.ts` 中的条件判断）

---

## 2. 固定设计文档模板

### 2.1 模板定义

新建 `src/lib/shared/doc-templates.ts`，导出设计文档模板常量：

```
# {项目名称} - 产品设计文档

## 1. 项目概述
{项目背景和目标的简要描述}

## 2. 用户故事 / 用例
- 作为 {角色}，我希望 {功能}，以便 {价值}
- ...

## 3. 功能需求
### 3.1 {功能模块名}
- 需求描述
- 验收标准

## 4. 非功能性需求
- 性能：...
- 安全：...
- 可用性：...

## 5. 技术选型建议
| 领域 | 推荐方案 | 理由 |

## 6. 约束条件
- 技术约束：...
- 业务约束：...

## 7. 优先级排序
| 优先级 | 功能 | 理由 |
P0 (必须) / P1 (重要) / P2 (可选)

## 8. 成功标准
- 可量化、可测试的标准
```

### 2.2 生成时使用

`/api/workflows/[id]/chat/generate` 端点在调用 LLM 生成文档时：

- system prompt 包含完整模板
- 明确要求：严格遵循模板格式，不得增删章节标题，每个章节必须有实质内容
- 对话历史作为 context 提供

---

## 3. 门禁用户审批系统

### 3.1 门禁评估流程

改造后的门禁流程：

1. **自动检查** — 结构校验 + LLM 评分 + 测试执行（如适用），生成 `GateEvalResult`
2. **判断路径**（仅考虑该门禁适用的检查项，`runTests: false` 的门禁不计测试维度）：
   - 所有适用检查项均失败（如：结构校验失败 AND 评分低于阈值；对于 `runTests: true` 的门禁还需 AND 测试失败）→ **自动打回**，不暂停，直接进入重试逻辑
   - 任一适用检查项通过 → 工作流进入 `paused` 状态，gate 状态设为 `waiting_human`，发出 `gate_waiting_human` 事件
3. **用户审批** — 前端弹出模态弹窗，展示自动检查详情
4. **用户操作**：
   - 通过 → 工作流恢复，进入下一阶段
   - 打回（附理由） → 用户理由作为 feedback 喂回 agent 重试

### 3.2 API 改动

现有 `GET /api/workflows/[id]/gates` 返回增加 `evalResult` 字段。

新增端点：

- `POST /api/workflows/[id]/gates/[gateId]/approve` — 用户审批通过
  - 将 gate 状态更新为 `passed`，`humanDecision` 设为 `approved`
  - 恢复工作流执行

- `POST /api/workflows/[id]/gates/[gateId]/reject` — 用户打回
  - body: `{ reason: string }`
  - 将 gate 状态更新为 `failed`，`humanDecision` 设为 `rejected`，`humanFeedback` 存储理由
  - 恢复工作流执行并触发重试

### 3.3 数据模型扩展

`gates` 表新增字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `evalResult` | TEXT (nullable, JSON 序列化) | 完整自动检查结果 |
| `humanDecision` | TEXT (nullable) | `approved` / `rejected` |
| `humanFeedback` | TEXT (nullable) | 用户打回理由 |

#### 迁移策略

当前项目使用 SQLite + Drizzle ORM。schema 变更处理方式：

- 在 `schema.ts` 中为 `gates` 表添加三个 nullable TEXT 列
- 使用 Drizzle 的 `drizzle-kit push` 命令同步 schema 到 SQLite（适用于开发环境，无需手写 migration）
- 生产环境部署时使用 `drizzle-kit generate` 生成 migration SQL 文件

### 3.4 工作流引擎改动

在 `runner.ts` 的门禁评估后新增暂停逻辑：

```
evalResult = gateEvaluator.evaluate(...)

if (全部失败):
  // 自动打回，走现有重试逻辑
  gateAttempts++
  result = evalResult.feedback
  continue

// 非全部失败 → 暂停等人
gate.status = 'waiting_human'
gate.evalResult = evalResult
workflow.status = 'paused'
emit('gate_waiting_human', { gateId, evalResult })
await waitForHumanDecision(gateId)  // 挂起直到 approve/reject API 被调用

if (humanDecision === 'approved'):
  break  // 进入下一阶段
else:
  gateAttempts++
  result = humanFeedback  // 用户理由作为 feedback
  continue  // 重试
```

### 3.5 暂停-恢复机制

引擎需要支持挂起和外部唤醒。实现方式：

- 在 `runner.ts` 中使用 `Promise` + 外部 resolver 模式
- 将 resolver 存储在一个进程级 Map（`pendingGates: Map<gateId, { resolve }>`)
- approve/reject API 调用时查找对应 resolver 并调用
- 同样的机制复用于 brainstorming chat 的暂停-恢复

#### 服务器重启恢复

进程级 Map 在服务器重启后丢失。恢复机制：

- 服务器启动时，扫描 DB 中状态为 `paused` 的工作流和 `waiting_human` 的门禁
- 对于 `waiting_human` 门禁：不需要重建 resolver，因为门禁状态已持久化在 DB 中。approve/reject API 被调用时，直接通过 DB 状态判断，然后重新启动 `WorkflowRunner.run()` 从暂停的阶段继续执行
- 对于 brainstorming 暂停：同理，`/chat/generate` API 被调用时检查工作流状态为 `paused`，直接恢复执行
- 即：API 端点不依赖内存中的 resolver，而是先检查 DB 状态，若工作流处于 `paused` 则直接启动 runner 从当前阶段继续

---

## 4. 门禁规则可视化

### 4.1 模态弹窗组件

新建 `src/components/workflow/gate-approval-modal.tsx`：

- 触发条件：收到 `gate_waiting_human` SSE 事件时自动弹出
- 布局：
  - 顶部：门禁名称 + 待审批状态 badge + 总评分
  - 中部：检查项清单，每项包含：
    - 状态图标（✓ 通过 / ✕ 失败 / — 不适用）
    - 检查名称
    - 摘要结果（如 "8/8", "3.8/5"）
    - "展开"按钮 → 点击展开详细报告
  - 展开详情包含：
    - 结构校验：逐项列出哪些章节通过/缺失
    - LLM 评分：每个维度的分数 + 理由
    - 测试结果：测试输出日志
  - 底部：打回理由输入框（选填） + "通过"按钮（teal）+ "打回"按钮（红色边框）

### 4.2 侧边栏门禁增强

`PhaseSidebar` 中的门禁列表增强：

- 每个门禁显示状态图标 + 名称 + 简要结果（如评分）
- `waiting_human` 状态的门禁显示脉动动画提示
- 点击门禁可重新打开审批弹窗查看详情

---

## 5. 结构校验脚本增强

### 5.1 brainstorming→planning 门禁

更新 `gate-evaluator.ts` 中的结构检查，校验设计文档模板的 8 个章节：

```typescript
structureChecks: (content: string) => {
  const errors: string[] = [];
  const requiredSections = [
    { pattern: /##\s*1\.\s*项目概述/,       name: "1. 项目概述" },
    { pattern: /##\s*2\.\s*用户故事/,       name: "2. 用户故事 / 用例" },
    { pattern: /##\s*3\.\s*功能需求/,       name: "3. 功能需求" },
    { pattern: /##\s*4\.\s*非功能性需求/,   name: "4. 非功能性需求" },
    { pattern: /##\s*5\.\s*技术选型/,       name: "5. 技术选型建议" },
    { pattern: /##\s*6\.\s*约束/,           name: "6. 约束条件" },
    { pattern: /##\s*7\.\s*优先级/,         name: "7. 优先级排序" },
    { pattern: /##\s*8\.\s*成功标准/,       name: "8. 成功标准" },
  ];
  for (const sec of requiredSections) {
    if (!sec.pattern.test(content)) errors.push(`缺少「${sec.name}」章节`);
  }
  // 用户故事格式校验
  if (!content.match(/作为\s*.+[，,]\s*我希望\s*.+[，,]\s*以便/)) {
    errors.push("用户故事未使用「作为...我希望...以便...」格式");
  }
  // 优先级分类校验
  if (!content.match(/P0|P1|P2/)) {
    errors.push("优先级排序缺少 P0/P1/P2 分类");
  }
  return errors;
}
```

### 5.2 其他门禁

planning→implementing 和 implementing→finishing 的结构检查保持现有逻辑不变。

---

## 6. 浅色主题

### 6.1 CSS 变量替换

更新 `globals.css` 中的 `:root` 变量：

| 变量 | 旧值 | 新值 |
|------|------|------|
| `--surface-0` | `#0b0e14` | `#f3f4f8` |
| `--surface-1` | `#111520` | `#ffffff` |
| `--surface-2` | `#171c2a` | `#ebedf5` |
| `--surface-3` | `#1e2436` | `#e0e3ed` |
| `--surface-4` | `#262d42` | `#d0d4e0` |
| `--accent` | `#22d3bb` | `#16a394` |
| `--accent-dim` | `#1a9e8d` | `#128a7e` |
| `--accent-glow` | `rgba(34,211,187,0.15)` | `rgba(22,163,148,0.1)` |
| `--accent-glow-strong` | `rgba(34,211,187,0.3)` | `rgba(22,163,148,0.2)` |
| `--success` | `#34d399` | `#10b981` |
| `--warning` | `#fbbf24` | `#f59e0b` |
| `--error` | `#f87171` | `#ef4444` |
| `--info` | `#60a5fa` | `#3b82f6` |
| `--text-primary` | `#e8ecf4` | `#1a1d27` |
| `--text-secondary` | `#8b95ad` | `#555a70` |
| `--text-muted` | `#555f78` | `#8890a8` |
| `--border` | `#1e2436` | `#e0e3ed` |
| `--border-hover` | `#2a3350` | `#c8cdd8` |

### 6.2 组件适配

需要适配的 hardcoded 颜色和样式：

- `btn-primary` hover 颜色调整
- `card:hover` 阴影从深色投影改为浅色投影
- `body::before` noise overlay 去除或降低（浅色背景下噪点不美观）
- Phase/Gate node 组件中的 rgba 背景色调整
- Monitor 日志区域配色适配
- 各组件 JSX inline styles 中 hardcoded 的 `rgba(...)` 值（如 `project/[id]/page.tsx` 中的错误提示背景色 `rgba(248,113,113,0.1)` 等）需同步更新

### 6.3 不做暗色主题切换

本次只实现浅色主题，不做暗/亮切换功能。

---

## 7. 涉及改动的文件清单

### 新增文件

| 文件路径 | 说明 |
|----------|------|
| `src/app/api/workflows/[id]/chat/route.ts` | Chat API (GET/POST) |
| `src/app/api/workflows/[id]/chat/generate/route.ts` | 生成设计文档 API |
| `src/app/api/workflows/[id]/gates/[gateId]/approve/route.ts` | 门禁审批通过 API |
| `src/app/api/workflows/[id]/gates/[gateId]/reject/route.ts` | 门禁打回 API |
| `src/components/workflow/chat-panel.tsx` | 聊天界面组件 |
| `src/components/workflow/gate-approval-modal.tsx` | 门禁审批模态弹窗组件 |
| `src/lib/shared/doc-templates.ts` | 设计文档模板常量 |

### 修改文件

| 文件路径 | 改动内容 |
|----------|----------|
| `src/lib/orchestrator/runner.ts` | 暂停-恢复逻辑、brainstorming chat 集成、门禁人工审批流程 |
| `src/lib/orchestrator/gate-evaluator.ts` | 结构检查更新为 8 章节校验 |
| `src/lib/db/schema.ts` | gates 表新增 evalResult/humanDecision/humanFeedback 字段 |
| `src/lib/db/repositories/gate.ts` | 新增 updateEvalResult / updateHumanDecision 方法 |
| `src/app/globals.css` | 浅色主题变量替换 + 组件样式适配 |
| `src/app/project/[id]/page.tsx` | 新增 chat tab、门禁审批弹窗集成、SSE 事件处理 |
| `src/components/workflow/phase-sidebar.tsx` | 门禁列表增强 |
| `src/components/workflow/canvas.tsx` | 配色适配 |
| `src/components/workflow/nodes/phase-node.tsx` | 配色适配 |
| `src/components/workflow/nodes/gate-node.tsx` | 配色适配 |
| `src/components/workflow/agent-panel.tsx` | 配色适配 |
| `src/components/common/header.tsx` | 配色适配 |
| `src/app/page.tsx` | 配色适配 |
| `src/app/layout.tsx` | 配色适配 |
| `src/app/docs/page.tsx` | 配色适配 |
| `src/components/docs/faq-accordion.tsx` | 配色适配 |
| `src/hooks/use-sse.ts` | SSE 连接条件扩展，支持 `paused` 状态 |
