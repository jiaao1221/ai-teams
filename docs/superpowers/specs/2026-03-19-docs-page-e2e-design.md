# 中文使用文档页面 + 工作流执行补全 + E2E 全流程验证

日期：2026-03-19
状态：草案

## 1. 概述

### 1.1 目标

1. 在应用中添加独立的中文使用文档页面（`/docs`），面向非技术用户
2. 补全工作流执行功能，使 Agent 能真正调用 LLM 完成任务
3. 用 Playwright E2E 测试按照文档描述的流程，端到端跑通整个应用

### 1.2 目标读者

产品经理/非技术用户——文档侧重操作步骤和界面引导。

### 1.3 范围

- 前端：新增 `/docs` 页面，Header 添加导航链接
- 后端：补全 Worker LLM 调用、Run API 启动 Engine、阶段推进、状态持久化
- 测试：E2E 全流程验证（创建项目 → 配置 Agent → 运行工作流 → 验证产出物）

---

## 2. 中文文档页面

### 2.1 路由与入口

- 路由：`/docs`，文件 `src/app/docs/page.tsx`
- Header 组件（`src/components/common/header.tsx`）添加"使用文档"链接
- 使用 Next.js `Link` 组件导航

### 2.2 页面结构

```
┌─────────────────────────────────────────────┐
│ Header  [AI Teams] [使用文档] [Settings] [API Keys] │
├─────────────────────────────────────────────┤
│ 使用文档                                      │
│ [端到端使用流程] [界面功能介绍] [常见问题]            │
├─────────────────────────────────────────────┤
│ § 端到端使用流程                                │
│   步骤 1~7                                    │
├─────────────────────────────────────────────┤
│ § 界面功能介绍                                  │
│   按页面分区说明                                │
├─────────────────────────────────────────────┤
│ § 常见问题                                     │
│   可折叠 Q&A                                  │
└─────────────────────────────────────────────┘
```

### 2.3 内容板块

**板块一：端到端使用流程**（步骤式引导）

1. 创建项目 — 在首页输入项目名称，点击"Create"按钮
2. 进入项目 — 点击项目卡片进入项目详情页
3. 了解工作流阶段 — 左侧栏展示四个阶段：头脑风暴 → 规划 → 实现 → 收尾
4. 查看画布 — 中央区域的可视化画布展示阶段节点和质量门禁
5. 管理 Agent — 右侧栏查看和配置 AI Agent
6. 运行工作流 — 启动自动化流程，Agent 按阶段协作完成任务
7. 查看产出物 — 在左侧栏"Artifacts"区域查看生成的文档、代码等

**板块二：界面功能介绍**（按页面分区）

- 首页：项目列表、创建项目表单
- 项目详情页：三栏布局
  - 左侧栏：阶段（Phases）、门禁（Gates）、产出物（Artifacts）
  - 中央画布：React Flow 可视化工作流、标签页（Canvas/Chat/Monitor）
  - 右侧栏：Agent 列表、活动日志

**板块三：常见问题**（FAQ，可折叠展开）

- 如何配置 API 密钥？
- 支持哪些 AI 模型？
- 工作流阶段之间的门禁是什么？
- 如何查看 Agent 的执行日志？

### 2.4 技术实现

- 页面主体为服务端组件（Server Component），静态内容无需发送 JS 到客户端
- FAQ 折叠交互提取为独立的客户端组件 `src/components/docs/faq-accordion.tsx`（`"use client"` + `useState`）
- Tailwind 排版，复用现有暗色主题样式
- 页面内锚点导航（`#guide`、`#ui`、`#faq`）
- 无额外依赖

---

## 3. 补全工作流执行功能

### 3.1 当前状态分析

| 组件 | 现状 | 缺失 |
|------|------|------|
| `worker.ts` | 收到 `task_assign` 返回 `"placeholder"` | 未调用 LLM |
| `/api/workflows/[id]/run` | 只创建 `workflowRun` 记录 | 未启动 Engine |
| `WorkflowEngine` | 内存状态机，有 start/passGate/complete | 未与 API/DB 集成 |
| `TaskScheduler` | DAG 调度逻辑完整 | 未被调用 |
| `GateChecker` | 条件评估逻辑完整 | 未被调用 |
| `AgentRuntime` | 子进程管理完整 | 未与 Engine 集成 |
| `LLMGateway` + `AnthropicProvider` | LLM 调用逻辑完整 | 未被 worker 使用 |
| 项目详情页 | 静态展示 | 不刷新运行状态 |

### 3.2 需要补全的核心链路

```
POST /api/workflows/[id]/run
  → 创建 workflowRun 记录
  → 实例化 WorkflowEngine + TaskScheduler
  → Engine.start()
  → Scheduler.getReady() 获取可执行任务
  → AgentRuntime.spawn() 启动 worker
  → Runtime.send(task_assign) 分发任务
  → Worker 调用 LLMGateway.chat() 执行 LLM
  → Worker 返回 task_complete + artifact 内容
  → 持久化 artifact 到数据库
  → Scheduler.markStatus(completed)
  → GateChecker.evaluate() 检查门禁
  → Engine.passGate() 推进阶段
  → 更新 project.phase + workflow.status
  → 循环直到所有阶段完成
  → Engine.complete()
```

### 3.3 文件变更清单

**修改文件：**

1. `src/lib/agents/worker.ts` — 集成 LLMGateway，收到 task_assign 后调用 LLM，返回真实结果
2. `src/app/api/workflows/[id]/run/route.ts` — 启动 WorkflowEngine，编排完整执行流程
3. `src/app/project/[id]/page.tsx` — 添加轮询机制刷新项目状态和产出物

**新增文件：**

4. `src/lib/orchestrator/runner.ts` — 工作流运行器，串联 Engine + Scheduler + Runtime + DB，封装完整执行逻辑

### 3.4 Worker LLM 集成设计

`worker.ts` 修改：

```
收到 task_assign:
  1. 从 env 读取 AGENT_CONFIG（含 llmConfig）
  2. 从 process.env 读取 API Key（如 ANTHROPIC_API_KEY）
     - Worker 是子进程，继承父进程的 env，可直接访问环境变量
     - 直接实例化 AnthropicProvider(apiKey)，不经过 LLMGateway 单例
  3. 构造 ChatRequest（system prompt + task description）
  4. 调用 provider.chat()
  5. 发送 task_complete，payload 包含 LLM 响应内容
  6. 如果出错，发送 task_error
```

注意：`AgentRuntime.spawn()` 使用 `path.join(__dirname, "worker.js")` 定位 worker 文件。在 Next.js 构建环境中 `__dirname` 可能指向打包输出目录。需要在 `next.config.ts` 的 `serverExternalPackages` 中排除 worker 相关模块，或在 runner 中使用绝对路径。

### 3.5 WorkflowRunner 设计

新增 `src/lib/orchestrator/runner.ts`：

```typescript
class WorkflowRunner {
  constructor(
    private db: Database,
    private engine: WorkflowEngine,
    private runtime: AgentRuntime,
    private projectId: string
  )

  // 主执行循环
  async run(runId: string): Promise<void> {
    try {
      // 1. 创建四个默认任务（每阶段一个，顺序依赖）
      const tasks = this.createDefaultTasks(runId);
      const scheduler = new TaskScheduler(tasks);

      engine.start();

      // 2. 按阶段顺序执行
      for (const phase of PHASE_ORDER) {
        // 获取当前阶段的就绪任务
        const ready = scheduler.getReady();
        const phaseTask = ready.find(t => t.id.startsWith(`task:${phase}`));
        if (phaseTask) {
          await this.executeTask(phaseTask, runId, phase);
          scheduler.markStatus(phaseTask.id, "completed");
        }

        // 3. 评估门禁条件并推进
        this.evaluateGateAndAdvance(phase);
      }

      engine.complete();
      // 持久化最终状态：workflowRun.status = "completed"
      this.persistRunStatus(runId, "completed");
    } catch (err) {
      engine.fail(String(err));
      this.persistRunStatus(runId, "failed");
    }
  }

  // 创建四个默认任务，顺序依赖
  private createDefaultTasks(runId: string): SchedulableTask[] {
    // 在 DB 中创建 4 条 task 记录，title 编码阶段信息：
    //   "brainstorming:generate-spec"
    //   "planning:generate-plan"       dependsOn: [brainstorming task]
    //   "implementing:generate-code"   dependsOn: [planning task]
    //   "finishing:generate-report"    dependsOn: [implementing task]
    // title 格式为 "{phase}:{action}"，runner 通过 title.split(":")[0] 获取阶段
  }

  // 执行单个任务
  private async executeTask(task, runId, phase): Promise<void> {
    // 1. spawn agent → send task_assign（含上一阶段 artifact 作为上下文）
    // 2. 等待 task_complete 消息
    // 3. 将 LLM 响应保存为 artifact（type 由阶段决定）
    //    - brainstorming → artifact type: spec
    //    - planning → artifact type: plan
    //    - implementing → artifact type: code
    //    - finishing → artifact type: report
    // 4. 更新 task.status = "completed"
    // 5. kill agent 子进程
  }

  // 评估门禁并推进阶段
  private evaluateGateAndAdvance(currentPhase: WorkflowPhase): void {
    // 1. 从 DB 加载当前阶段对应的 gate 记录
    // 2. 对每个 condition（type: "artifact_exists"）：
    //    查询 ArtifactRepository.findByProjectId(projectId)
    //    检查对应 type 的 artifact 是否存在
    //    如果存在，设置 condition.met = true
    // 3. 调用 GateChecker.evaluate(conditions)
    // 4. 如果返回 "passed"：
    //    - 更新 gate.status = "passed" 到 DB
    //    - engine.passGate(currentPhase)
    //    - 更新 project.phase 到下一阶段
    // 5. 如果返回 "failed"：标记 run 为 failed
  }

  private persistRunStatus(runId: string, status: string): void {
    // 更新 workflowRuns 表的 status 和 completedAt
  }
}
```

### 3.6 Run API 修改

`/api/workflows/[id]/run` POST handler：

```
1. 查找 workflow
2. 创建 workflowRun 记录
3. 实例化 WorkflowRunner（传入 db, engine, runtime, projectId）
4. 异步启动 runner.run()，用 .catch() 包裹确保异常时标记 run 为 failed：
   runner.run(runId).catch(err => {
     // 标记 workflowRun.status = "failed"
     // 记录错误到 workflowEvents
   })
5. 返回 201 + run 记录
```

注意：runner 在内存中异步执行，服务器重启会丢失运行中的工作流。这是当前简化版本的已知限制，后续可通过事件溯源（workflowEvents 表）实现恢复。

### 3.7 前端状态刷新

项目详情页添加轮询：

```
useEffect 中设置 setInterval（每 3 秒）：
  - GET /api/projects/[id] → 更新 project.phase
  - GET /api/workflows/[id] → 更新 workflow status（该端点已存在）
  - GET /api/projects/[id]/artifacts → 获取产出物列表（新增端点）
  - 将 gates 和 artifacts 数据传入 PhaseSidebar
当 workflow.status === "completed" 或 "failed" 时停止轮询
```

### 3.8 简化决策

为了控制范围，做以下简化：

- 每个阶段只有一个默认任务（由 WorkflowRunner.createDefaultTasks() 在运行时自动创建）
- 任务通过 title 字段编码阶段信息，格式为 `"{phase}:{action}"`（如 `"brainstorming:generate-spec"`），runner 通过 `title.split(":")[0]` 获取所属阶段。不修改 tasks 表 schema。
- Brainstorming 阶段任务：让 LLM 根据项目描述生成需求摘要（artifact type: spec）
- Planning 阶段任务：让 LLM 根据需求生成实现计划（artifact type: plan）
- Implementing 阶段任务：让 LLM 根据计划生成代码（artifact type: code）
- Finishing 阶段任务：让 LLM 生成总结报告（artifact type: report）
- 门禁条件简化为 `artifact_exists`（上一阶段产出物存在即通过）
- 不使用 Docker sandbox（直接在 worker 进程中调用 LLM）
- 使用轮询而非 WebSocket 刷新前端状态
- Agent 与工作流的关联：agents 表无 projectId/workflowId 外键。WorkflowRunner 在执行任务时，从 DB 查找可用 agent（status=idle），将其 id 写入 task.agentId。E2E 测试通过 API 预先创建 agent，runner 自动选取。

---

## 4. E2E 全流程测试

### 4.1 测试位置

追加到现有 `e2e/app.spec.ts`。

### 4.2 测试场景

新增 `test.describe("Documentation Page & End-to-End Workflow")`：

**文档页面验证：**

1. Header 中"使用文档"链接可见
2. 点击链接导航到 `/docs`
3. 页面标题"使用文档"可见
4. 三个板块锚点导航存在
5. 端到端使用流程的所有步骤标题可见
6. 界面功能介绍的各区域说明可见
7. FAQ 问题可见，点击可展开/折叠

**全流程功能验证：**

8. 首页创建项目
9. 进入项目详情页，验证三栏布局
10. 验证画布渲染（React Flow + 阶段节点 + 门禁节点）
11. 通过 API 创建 Agent（配置 Anthropic provider + 真实 API Key）
12. 通过 API 触发工作流运行
13. 轮询等待工作流执行（超时 120s）
14. 验证阶段从 brainstorming 推进
15. 验证产出物生成（至少有一个 artifact）
16. 验证工作流最终状态为 completed
17. 回到首页验证项目阶段状态已更新

### 4.3 测试前置条件

- 应用运行在 `localhost:3000`
- 环境变量 `ANTHROPIC_API_KEY` 已配置
- 全流程测试的 test timeout 设置为 180s（LLM 调用耗时较长）
  - 其中工作流轮询最多等待 120s
  - 剩余 60s 用于页面导航、创建项目、验证 UI 等步骤（绰绰有余）
- 文档页面测试使用默认 30s timeout

### 4.4 测试辅助

- 使用 `request` fixture 直接调用 API（创建 Agent、触发 run）
- 使用 `page.waitForFunction` 或轮询检查状态变化
- 测试结束后不清理数据（避免影响其他测试的复杂性）

---

## 5. 文件变更总览

| 操作 | 文件 | 说明 |
|------|------|------|
| 新增 | `src/app/docs/page.tsx` | 中文使用文档页面（Server Component） |
| 新增 | `src/components/docs/faq-accordion.tsx` | FAQ 折叠交互组件（Client Component） |
| 新增 | `src/lib/orchestrator/runner.ts` | 工作流运行器 |
| 新增 | `src/app/api/projects/[id]/artifacts/route.ts` | 产出物查询 API |
| 修改 | `src/components/common/header.tsx` | 添加"使用文档"导航链接 |
| 修改 | `src/lib/agents/worker.ts` | 集成 LLM 调用（直接实例化 AnthropicProvider） |
| 修改 | `src/app/api/workflows/[id]/run/route.ts` | 启动 WorkflowRunner，含 .catch() 错误处理 |
| 修改 | `src/app/project/[id]/page.tsx` | 添加状态轮询和数据刷新 |
| 修改 | `e2e/app.spec.ts` | 追加文档页面 + 全流程 E2E 测试 |

---

## 6. 风险与缓解

| 风险 | 缓解措施 |
|------|----------|
| LLM 调用耗时长导致 E2E 测试超时 | 设置 180s 超时，使用简短的 system prompt |
| LLM 响应不确定性 | 测试只验证产出物存在，不验证具体内容 |
| API Key 未配置导致测试失败 | 测试前检查环境变量，跳过或报错提示 |
| Worker 子进程异常退出 | Runner 中 try/catch 包裹，标记 run 为 failed |
| 服务器重启丢失运行中工作流 | 已知限制，后续可通过 workflowEvents 事件溯源恢复 |
| Worker 路径在 Next.js 打包后失效 | 在 next.config.ts serverExternalPackages 中排除 |
