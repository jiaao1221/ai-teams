---
title: AI Teams — 可视化 AI 团队端到端软件开发平台
date: 2026-03-19
status: draft
---

# AI Teams 设计文档

## 1. 概述

AI Teams 是一个可视化的多智能体协作平台，专注于软件开发全流程自动化。用户通过 Web UI 配置 AI 团队、编排工作流，平台自动完成从需求分析到代码交付的端到端流程。

### 1.1 核心定位

- 软件开发专用（非通用任务平台）
- 纯 Web UI 交互（拖拽式工作流编排）
- 本地自托管部署（docker-compose 一键启动）

### 1.2 设计灵感

参考 Superpowers Skills 的成熟流程模型：阶段驱动 + 硬门禁 + 横切关注点，而非 MetaGPT/ChatDev 的简单角色流水线。

### 1.3 技术栈

- 全栈：TypeScript + Next.js (App Router)
- 前端：React + React Flow（工作流画布）+ TailwindCSS
- 后端：Next.js API Routes + WebSocket (socket.io)
- 数据库：SQLite (better-sqlite3) + Drizzle ORM (drizzle-kit 管理 schema 迁移)
- Agent 运行时：Node.js 子进程 (child_process.fork)
- 代码沙箱：Docker 容器
- LLM：多模型支持（Claude、GPT、Gemini、本地模型）

## 2. 系统架构

### 2.1 架构模式：模块化单体 + 进程隔离

Next.js 单体应用，内部按领域模块化。Agent 运行在独立子进程中，通过 IPC 通信。Docker 容器做代码执行沙箱。

### 2.2 核心模块

| 模块 | 职责 | 技术 |
|------|------|------|
| UI Layer | 工作流画布、实时监控、产出物预览 | React + React Flow |
| API Layer | REST API + WebSocket 推送 | Next.js API Routes + socket.io |
| Orchestrator | 工作流引擎、任务调度、Agent 生命周期 | 自研状态机 |
| LLM Gateway | 多模型统一接口、API Key 管理、Token 计量 | 适配器模式 |
| Agent Runtime | Agent 子进程管理、IPC 通信 | child_process.fork |
| Sandbox Manager | Docker 容器生命周期、文件系统挂载 | dockerode |

### 2.3 通信方式

- 浏览器 ↔ 服务端：WebSocket（实时状态推送）+ REST（CRUD 操作）
- 主进程 ↔ Agent 子进程：Node.js IPC（process.send / process.on）
- Agent ↔ Docker 沙箱：Docker API（dockerode）
- Agent ↔ LLM：HTTP（各厂商 SDK）

### 2.4 状态持久化（事件溯源）

Orchestrator 采用事件溯源模式持久化状态，确保进程崩溃后可恢复：

```typescript
interface WorkflowEvent {
  id: string;
  workflowId: string;
  type: "phase_started" | "phase_completed" | "task_started" | "task_completed"
      | "task_failed" | "gate_checked" | "gate_passed" | "gate_failed"
      | "agent_spawned" | "agent_crashed" | "human_intervention";
  payload: Record<string, unknown>;
  timestamp: Date;
}
```

- 所有状态变更先写入 `workflow_events` 表（append-only）
- Orchestrator 启动时从事件日志重放恢复状态
- 每个 Task 完成时作为一个检查点，Agent 崩溃后从最近的 Task 检查点恢复
- SQLite WAL 模式确保写入原子性

### 2.5 任务调度

调度器基于依赖图（DAG）决定任务执行顺序：

1. 从 `Task.dependsOn` 构建有向无环图
2. 入度为 0 且状态为 `pending` 的任务可立即调度
3. 任务完成后更新依赖图，释放下游任务
4. 独立任务（无共享文件）可并行分派给不同 Agent 子进程

## 3. 工作流引擎

### 3.1 四阶段模型

参考 Superpowers Skills 的流程，工作流分为四个阶段，每个阶段有明确的准入/准出门禁：

```
IDEA → [头脑风暴] 🚧 → [规划] 🚧 → [实现] 🚧 → [完成] → DONE
         🚧 = 硬门禁（必须通过才能进入下一阶段）
```

#### 阶段一：头脑风暴（Brainstorming）

步骤：
1. 探索项目上下文
2. 逐个澄清问题（多选题优先）
3. 提出 2-3 种方案 + 推荐
4. 逐节展示设计，逐节确认
5. 写入设计文档
6. AI 审查循环（最多 3 轮）

出口门禁：
- 设计文档已写入并提交
- AI 审查通过
- 人类确认设计文档

#### 阶段二：规划（Planning）

步骤：
1. 范围检查（大项目拆分子计划）
2. 映射文件结构
3. 编写 TDD 任务（每个 2-5 分钟粒度）
   - 写失败测试 → 验证失败
   - 写最小实现 → 验证通过
   - 提交
4. AI 计划审查循环（最多 3 轮）
5. 人类确认计划

出口门禁：
- 计划文档已写入
- 每个任务有精确的文件路径和代码
- AI 审查通过
- 人类确认计划

#### 阶段三：实现（Implementation）

每个任务的执行循环：
1. 分派 Agent 子进程执行任务
2. TDD 循环：RED → GREEN → REFACTOR
3. 遇到 Bug → 系统化调试（4 阶段根因分析）
4. 规格审查（代码是否符合设计？）
5. 质量审查（代码质量是否达标？）
6. 验证通过 → 标记完成，下一个任务

每个任务的门禁：
- 规格审查通过
- 质量审查通过
- 所有测试通过（有证据）

#### 阶段四：完成（Finishing）

步骤：
1. 全量测试通过（硬门禁）
2. 最终代码审查（全局视角）
3. 用户选择交付方式（合并/PR/保留/丢弃）
4. 清理工作区

入口门禁：
- 所有任务已完成
- 所有审查已通过
- 全量测试通过

### 3.2 横切关注点

贯穿实现阶段每个任务的质量保障机制：

| 关注点 | 触发条件 | 核心规则 |
|--------|----------|----------|
| TDD | 所有代码编写 | 先写测试再写代码，无例外 |
| 系统化调试 | 任何 Bug/测试失败 | 先找根因再修复，4 阶段流程 |
| 代码审查 | 每个任务完成后 | 两阶段：规格合规 → 代码质量 |
| 验证 | 任何完成声明前 | 必须有运行证据，不接受推测 |
| 并行执行 | 独立任务 | 无共享状态的任务可并发 |

### 3.3 执行模式

- 全自动：一键启动，Agent 自动流转到底
- 逐步确认：每个 Agent 完成后暂停，等用户确认
- 混合模式：关键节点暂停确认，其余自动执行

### 3.4 人类介入

用户可在任何时刻：
- 暂停/恢复工作流
- 在门禁处审查并决策
- 直接与任意 Agent 对话
- 修改 Agent 的产出物
- 跳过或重试某个任务

## 4. 数据模型

### 4.1 Project（项目）

```typescript
interface Project {
  id: string;              // uuid
  name: string;
  description: string;
  phase: "brainstorming" | "planning" | "implementing" | "finishing";
  workflowId: string;
  sandboxId: string | null; // Docker 容器 ID
  config: ProjectConfig;
  createdAt: Date;
  updatedAt: Date;
}

interface ProjectConfig {
  llmKeys: Record<string, EncryptedKey>;  // provider -> 加密后的 key
  template: string | null;
  executionMode: "auto" | "step" | "hybrid";
}

// API Key 加密方案：AES-256-GCM
// 用户首次使用时设置 master password，派生加密密钥 (PBKDF2)
// 加密后的 key 存储 { ciphertext, iv, salt } 三元组
// 解密仅在 LLM Gateway 调用时进行，内存中不持久化明文
interface EncryptedKey {
  ciphertext: string;  // base64
  iv: string;          // base64
  salt: string;        // base64
}
```

### 4.2 Workflow（工作流）

```typescript
interface Workflow {
  id: string;
  projectId: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  gates: Gate[];
  status: "idle" | "running" | "paused" | "completed" | "failed";
  template: string | null;
}

interface WorkflowNode {
  id: string;
  type: "phase" | "task" | "gate";
  position: { x: number; y: number };  // React Flow 画布坐标
  data: PhaseData | TaskData | GateData;
}

interface PhaseData {
  phase: "brainstorming" | "planning" | "implementing" | "finishing";
  label: string;
  description: string;
}

interface TaskData {
  taskId: string;       // 关联 Task.id
  label: string;
  agentId: string;
}

interface GateData {
  gateId: string;       // 关联 Gate.id
  label: string;
  gateType: "auto" | "human" | "hybrid";
}

interface WorkflowEdge {
  id: string;
  source: string;  // node id
  target: string;  // node id
  type: "sequence" | "conditional" | "loop";
  condition?: string;  // 引用 Gate ID（如 "gate:design-review"），由门禁结果决定是否通过
}
```

### 4.3 Agent（智能体）

```typescript
interface Agent {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  tools: Tool[];
  llmConfig: LLMConfig;
  status: "idle" | "running" | "waiting" | "error";
  processId: number | null;  // 子进程 PID
}

interface LLMConfig {
  provider: "anthropic" | "openai" | "google" | "ollama" | "custom";
  model: string;
  temperature: number;
  maxTokens: number;
}

interface Tool {
  name: string;
  description: string;
  type: "file_read" | "file_write" | "shell" | "search" | "browser" | "custom";
  config: Record<string, unknown>;
}
```

### 4.4 Task（任务）

```typescript
interface Task {
  id: string;
  workflowId: string;
  agentId: string;
  title: string;
  description: string;
  steps: TaskStep[];
  dependsOn: string[];       // 依赖的任务 ID 列表（空 = 可立即执行）
  inputArtifacts: string[];
  outputArtifacts: string[];
  status: "pending" | "running" | "reviewing" | "completed" | "failed";
  reviews: Review[];
}

interface TaskStep {
  id: string;
  type: "write_test" | "verify_fail" | "write_code" | "verify_pass" | "refactor" | "commit";
  description: string;
  status: "pending" | "done" | "failed";
  output?: string;
}

interface Review {
  id: string;
  type: "spec" | "quality";
  status: "pending" | "passed" | "failed";
  feedback: string;
  reviewerAgentId: string;
}
```

### 4.5 Artifact（产出物）

```typescript
interface Artifact {
  id: string;
  projectId: string;
  type: "spec" | "plan" | "code" | "test" | "review" | "report";
  name: string;
  content: string;         // 文档类产出物直接存内容
  contentRef: string | null; // 代码类产出物存沙箱内文件路径
  producedBy: string;  // Agent ID
  version: number;
  createdAt: Date;
}
```

### 4.6 WorkflowRun（工作流执行记录）

```typescript
interface WorkflowRun {
  id: string;
  projectId: string;
  workflowId: string;
  status: "running" | "paused" | "completed" | "failed";
  startedAt: Date;
  completedAt: Date | null;
  // events 通过 runId 从 workflow_events 表查询加载，非直接存储
}
```

每次启动工作流创建一个新的 Run，支持查看历史执行记录和对比。

### 4.7 Message（消息）

```typescript
interface Message {
  id: string;
  agentId: string;
  runId: string;           // 关联 WorkflowRun
  role: "system" | "assistant" | "user" | "tool";
  content: string;
  toolCalls?: ToolCall[];
  tokenCount: number;
  createdAt: Date;
}

interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result?: string;
}
```

Agent 对话历史持久化到 SQLite，按 Agent + Run 维度查询。上下文窗口管理见 8.2 节。

### 4.8 Gate（门禁）

```typescript
interface Gate {
  id: string;
  workflowId: string;
  name: string;
  type: "auto" | "human" | "hybrid";
  conditions: GateCondition[];
  status: "pending" | "passed" | "failed" | "waiting_human";
  fromPhase: string;
  toPhase: string;
}

interface GateCondition {
  type: "artifact_exists" | "review_passed" | "tests_passed" | "human_approved";
  target: string;
  met: boolean;
}
```

### 4.9 关系

- Project 1:1 Workflow
- Project 1:N WorkflowRun（每次执行一个 Run）
- Workflow 1:N WorkflowNode
- Workflow 1:N Task
- Workflow 1:N Gate
- Task N:1 Agent
- Task N:N Artifact（输入/输出）
- Task 1:N Review
- Agent 1:1 LLMConfig

## 5. UI 设计

### 5.1 主界面布局

三栏布局：

- 左侧栏（200px）：项目阶段进度、门禁状态、产出物列表
- 中间区域（flex）：工作流画布 / 对话视图 / 监控视图（tab 切换）
- 右侧栏（240px）：Agent 实时状态、活动日志、人类介入点

### 5.2 工作流画布

基于 React Flow 的可视化画布：
- 节点类型：阶段节点（大）、任务节点（中）、门禁节点（菱形）
- 节点状态用颜色区分：完成（绿）、运行中（蓝/发光）、等待（灰）、失败（红）
- 支持拖拽添加新节点、连线编排
- 实时更新节点状态

### 5.3 对话视图

与 Agent 的实时对话界面：
- 选择目标 Agent 进行对话
- 查看 Agent 的思考过程和工具调用
- 人类可随时插入指令

### 5.4 监控视图

运行时数据面板：
- Token 消耗统计（按 Agent / 按模型）
- 任务执行时间线
- 错误和告警列表

## 6. Agent 预设模板

### 6.1 默认软件开发团队

| 角色 | 阶段 | 职责 | 推荐模型 |
|------|------|------|----------|
| 产品经理 | 头脑风暴 | 需求澄清、PRD 编写 | Claude Opus / GPT-4o |
| 架构师 | 规划 | 技术设计、任务拆分 | Claude Opus / GPT-4o |
| 工程师 | 实现 | TDD 编码、Bug 修复 | Claude Sonnet / GPT-4o-mini |
| 测试工程师 | 实现 | 测试编写、质量验证 | Claude Sonnet / GPT-4o-mini |
| 代码审查员 | 实现/完成 | 规格审查、质量审查 | Claude Haiku / GPT-4o-mini |

### 6.2 自定义角色

用户可通过 UI 创建自定义 Agent：
- 设置名称、角色描述、系统提示词
- 选择可用工具集
- 绑定 LLM 模型和参数
- 保存为可复用模板

## 7. 部署架构

### 7.1 本地部署

```yaml
# docker-compose.yml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data          # SQLite + 产出物
    environment:
      - DATABASE_URL=file:./data/ai-teams.db

  docker-proxy:
    image: tecnativa/docker-socket-proxy
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    environment:
      - CONTAINERS=1    # 允许容器操作
      - POST=1          # 允许创建
      - IMAGES=1        # 允许拉取镜像
    # app 通过 http://docker-proxy:2375 访问受限的 Docker API
    # 沙箱容器由 app 通过 dockerode 动态创建，不在 compose 中定义
```

### 7.2 目录结构

```
ai-teams/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── page.tsx            # 首页/项目列表
│   │   ├── project/[id]/       # 项目详情页
│   │   └── api/                # API Routes
│   │       ├── projects/       # 项目 CRUD
│   │       ├── workflows/      # 工作流操作
│   │       ├── agents/         # Agent 管理
│   │       └── ws/             # WebSocket 端点
│   ├── lib/
│   │   ├── orchestrator/       # 工作流引擎
│   │   │   ├── engine.ts       # 状态机核心
│   │   │   ├── gates.ts        # 门禁逻辑
│   │   │   └── scheduler.ts    # 任务调度
│   │   ├── agents/             # Agent 运行时
│   │   │   ├── runtime.ts      # 子进程管理
│   │   │   ├── worker.ts       # Agent Worker 入口
│   │   │   └── tools/          # Agent 可用工具
│   │   ├── llm/                # LLM Gateway
│   │   │   ├── gateway.ts      # 统一接口
│   │   │   ├── anthropic.ts    # Claude 适配器
│   │   │   ├── openai.ts       # GPT 适配器
│   │   │   ├── google.ts       # Gemini 适配器
│   │   │   └── ollama.ts       # 本地模型适配器
│   │   ├── sandbox/            # Docker 沙箱
│   │   │   └── manager.ts      # 容器生命周期
│   │   └── db/                 # 数据层
│   │       ├── schema.ts       # 表定义
│   │       └── queries.ts      # 查询封装
│   ├── components/             # React 组件
│   │   ├── workflow/           # 工作流画布组件
│   │   ├── agents/             # Agent 状态组件
│   │   └── common/             # 通用组件
│   └── types/                  # TypeScript 类型定义
├── sandbox/                    # Docker 沙箱镜像
│   └── Dockerfile
├── templates/                  # 工作流模板
│   └── software-dev.yaml       # 默认软件开发模板
├── docker-compose.yml
├── package.json
└── tsconfig.json
```

## 8. 错误处理

### 8.1 Agent 崩溃恢复

- Agent 子进程崩溃时，Orchestrator 捕获退出事件
- 自动重启 Agent 并恢复到最近的检查点
- 连续崩溃 3 次后暂停工作流，通知用户

### 8.2 LLM 调用失败

- 指数退避重试（最多 3 次）
- 支持 fallback 模型（如 Claude 不可用时切换到 GPT）
- Token 超限时的上下文压缩策略：
  1. 优先丢弃最早的工具调用结果（保留摘要）
  2. 若仍超限，用小模型（Haiku）对历史消息生成摘要替换原文
  3. 始终保留：系统提示词、当前任务描述、最近 3 轮对话
  4. 若压缩后仍超限，标记任务失败并通知用户

### 8.3 Docker 沙箱异常

- 执行超时自动终止容器（默认 5 分钟）
- 内存/CPU 限制防止资源耗尽
- 容器崩溃后自动清理并重建

## 9. 安全考虑

- API Key 加密存储：AES-256-GCM，用户 master password 通过 PBKDF2 派生密钥（见 4.1 EncryptedKey）
- Docker 沙箱安全：
  - 不直接挂载 `/var/run/docker.sock`，改用 Docker API 代理（docker-socket-proxy）限制可用操作
  - 代理仅允许：创建/启动/停止/删除容器、查看日志
  - 禁止：创建特权容器、挂载宿主机路径、修改网络配置
  - 沙箱容器以非 root 用户运行，启用 `--security-opt=no-new-privileges`
- 沙箱网络隔离（默认禁止外网访问，可按需开放）
- Agent 工具权限分级（读/写/执行）
- 所有 Agent 操作记录审计日志（写入 workflow_events 表）
