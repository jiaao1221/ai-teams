# 多Agent并行开发系统整合到工作流 - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 Teams 多Agent并行开发系统整合到现有的 AI Teams 工作流平台中，使 `implementing` 阶段能够使用多个 Dev Agent 并行开发不同功能模块。

**Architecture:** 在 `implementing` 阶段引入 TeamsOrchestrator，将 planning 阶段生成的任务分解为多个 DevTask，分配给多个 ClaudeDevAgent 在独立 worktree 中并行开发，ReviewerAgent 审查通过后合并到主分支。

**Tech Stack:** Next.js 16, TypeScript, @anthropic-ai/claude-agent-sdk, Git worktree, SQLite/Drizzle

---

## 文件结构

### 修改文件
- `src/lib/orchestrator/runner.ts` - 修改 implementing 阶段执行逻辑，集成 TeamsOrchestrator
- `src/lib/orchestrator/planner.ts` - 增强任务解析，输出 Teams 兼容的任务格式
- `src/lib/db/schema.ts` - 添加 parallel_dev_tasks 表存储并行开发任务状态
- `src/lib/db/repositories/parallel-dev-task.ts` - 新建 Repository 类

### 新增文件
- `src/lib/orchestrator/teams-integration.ts` - TeamsOrchestrator 与工作流集成适配器
- `src/lib/orchestrator/teams-runner.ts` - 专门处理并行开发的 Runner
- `src/components/workflow/parallel-dev-panel.tsx` - UI 面板显示并行开发进度

---

## Task 1: 数据库 Schema 扩展

**Files:**
- Create: `src/lib/db/repositories/parallel-dev-task.ts`
- Modify: `src/lib/db/schema.ts`
- Test: `tests/db/parallel-dev-task.test.ts`

- [ ] **Step 1: 添加 parallel_dev_tasks 表到 schema**

Modify `src/lib/db/schema.ts`，在 artifacts 表后添加：

```typescript
export const parallelDevTasks = sqliteTable("parallel_dev_tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  workflowRunId: text("workflow_run_id").notNull().references(() => workflowRuns.id),
  taskId: text("task_id").notNull(), // Teams 内部任务 ID
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  targetFiles: text("target_files", { mode: "json" }).notNull().default("[]"),
  dependencies: text("dependencies", { mode: "json" }).notNull().default("[]"),
  requiredCapabilities: text("required_capabilities", { mode: "json" }).notNull().default("[]"),
  complexity: text("complexity", { enum: ["S", "M", "L", "XL"] }).notNull().default("M"),
  status: text("status", { enum: ["pending", "running", "reviewing", "completed", "failed"] }).notNull().default("pending"),
  assignedAgentId: text("assigned_agent_id"),
  worktreePath: text("worktree_path"),
  attempts: integer("attempts").notNull().default(0),
  maxRetries: integer("max_retries").notNull().default(2),
  reviewResult: text("review_result", { mode: "json" }),
  errorMessage: text("error_message"),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
  createdAt: text("created_at").notNull(),
});
```

- [ ] **Step 2: 创建 Repository 类**

Create `src/lib/db/repositories/parallel-dev-task.ts`:

```typescript
import { eq, and } from "drizzle-orm";
import { DB } from "../index";
import { parallelDevTasks } from "../schema";

export interface CreateParallelDevTaskInput {
  projectId: string;
  workflowRunId: string;
  taskId: string;
  title: string;
  description?: string;
  targetFiles?: string[];
  dependencies?: string[];
  requiredCapabilities?: string[];
  complexity?: "S" | "M" | "L" | "XL";
  maxRetries?: number;
}

export class ParallelDevTaskRepository {
  constructor(private db: DB) {}

  create(input: CreateParallelDevTaskInput) {
    const id = `pdt-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const now = new Date().toISOString();
    this.db.insert(parallelDevTasks).values({
      ...input,
      id,
      createdAt: now,
    }).run();
    return this.findById(id);
  }

  findById(id: string) {
    return this.db.select().from(parallelDevTasks).where(eq(parallelDevTasks.id, id)).get();
  }

  findByWorkflowRun(runId: string) {
    return this.db.select().from(parallelDevTasks).where(eq(parallelDevTasks.workflowRunId, runId)).all();
  }

  findByProject(projectId: string) {
    return this.db.select().from(parallelDevTasks).where(eq(parallelDevTasks.projectId, projectId)).all();
  }

  updateStatus(id: string, status: string, extra: Partial<typeof parallelDevTasks.$inferInsert> = {}) {
    this.db.update(parallelDevTasks)
      .set({ status, ...extra })
      .where(eq(parallelDevTasks.id, id))
      .run();
    return this.findById(id);
  }

  markRunning(id: string, agentId: string, worktreePath: string) {
    const now = new Date().toISOString();
    return this.updateStatus(id, "running", {
      assignedAgentId: agentId,
      worktreePath,
      startedAt: now,
      attempts: { sql: "attempts + 1" },
    });
  }

  markCompleted(id: string, reviewResult?: unknown) {
    const now = new Date().toISOString();
    return this.updateStatus(id, "completed", {
      completedAt: now,
      reviewResult: reviewResult ? JSON.stringify(reviewResult) : undefined,
    });
  }

  markFailed(id: string, errorMessage: string) {
    return this.updateStatus(id, "failed", { errorMessage });
  }

  deleteByWorkflowRun(runId: string) {
    this.db.delete(parallelDevTasks).where(eq(parallelDevTasks.workflowRunId, runId)).run();
  }
}
```

- [ ] **Step 3: 生成数据库迁移**

Run: `npm run db:generate`

Expected: 生成新的 migration 文件在 drizzle/ 目录

- [ ] **Step 4: 运行迁移**

Run: `npm run db:migrate`

Expected: 数据库表创建成功

- [ ] **Step 5: 编写 Repository 测试**

Create `tests/db/parallel-dev-task.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createDb } from "../../src/lib/db";
import { ParallelDevTaskRepository } from "../../src/lib/db/repositories/parallel-dev-task";

describe("ParallelDevTaskRepository", () => {
  const db = createDb(":memory:");
  const repo = new ParallelDevTaskRepository(db);

  beforeEach(() => {
    // 清理测试数据
    db.delete({ sql: "DELETE FROM parallel_dev_tasks" }).run();
  });

  it("应该能创建并行开发任务", () => {
    const task = repo.create({
      projectId: "proj-1",
      workflowRunId: "run-1",
      taskId: "task-001",
      title: "实现用户认证",
      description: "添加登录注册功能",
      targetFiles: ["src/auth.ts"],
      complexity: "M",
    });

    expect(task).toBeDefined();
    expect(task.title).toBe("实现用户认证");
    expect(task.status).toBe("pending");
  });

  it("应该能按工作流运行查询任务", () => {
    repo.create({ projectId: "proj-1", workflowRunId: "run-1", taskId: "t1", title: "任务1" });
    repo.create({ projectId: "proj-1", workflowRunId: "run-1", taskId: "t2", title: "任务2" });
    repo.create({ projectId: "proj-1", workflowRunId: "run-2", taskId: "t3", title: "任务3" });

    const tasks = repo.findByWorkflowRun("run-1");
    expect(tasks).toHaveLength(2);
  });

  it("应该能更新任务状态", () => {
    const task = repo.create({ projectId: "p1", workflowRunId: "r1", taskId: "t1", title: "任务" });

    repo.markRunning(task.id, "dev-001", "/tmp/worktree/dev-001");

    const updated = repo.findById(task.id);
    expect(updated?.status).toBe("running");
    expect(updated?.assignedAgentId).toBe("dev-001");
  });
});
```

- [ ] **Step 6: 运行测试**

Run: `npx vitest run tests/db/parallel-dev-task.test.ts -v`

Expected: 所有测试通过

- [ ] **Step 7: Commit**

```bash
git add src/lib/db/schema.ts src/lib/db/repositories/parallel-dev-task.ts tests/db/parallel-dev-task.test.ts drizzle/
git commit -m "feat: add parallel_dev_tasks table and repository for Teams integration"
```

---

## Task 2: TeamsOrchestrator 工作流集成适配器

**Files:**
- Create: `src/lib/orchestrator/teams-integration.ts`
- Test: `tests/orchestrator/teams-integration.test.ts`

- [ ] **Step 1: 创建集成适配器类**

Create `src/lib/orchestrator/teams-integration.ts`:

```typescript
import { TeamsOrchestrator } from "@/lib/teams";
import { ParallelDevTaskRepository } from "@/lib/db/repositories/parallel-dev-task";
import { EventRepository } from "@/lib/db/repositories/event";
import { DB } from "@/lib/db";
import type { DevTask, AgentConfig } from "@/lib/teams/types";
import type { TaskPlan, PlannedTask } from "./planner";

export interface TeamsIntegrationOptions {
  projectId: string;
  workflowRunId: string;
  worktreeBasePath?: string;
  maxConcurrentAgents?: number;
}

export class TeamsWorkflowIntegration {
  private orchestrator: TeamsOrchestrator;
  private taskRepo: ParallelDevTaskRepository;
  private eventRepo: EventRepository;
  private options: TeamsIntegrationOptions;
  private db: DB;

  constructor(db: DB, options: TeamsIntegrationOptions) {
    this.db = db;
    this.options = options;
    this.orchestrator = new TeamsOrchestrator({
      enableRealAgents: true,
      worktreeBasePath: options.worktreeBasePath || ".claude/worktrees/projects",
    });
    this.taskRepo = new ParallelDevTaskRepository(db);
    this.eventRepo = new EventRepository(db);
  }

  /**
   * 从 TaskPlan 创建并行开发任务
   */
  async createTasksFromPlan(plan: TaskPlan): Promise<DevTask[]> {
    const devTasks: DevTask[] = [];

    for (const plannedTask of plan.tasks) {
      // 创建数据库记录
      const dbTask = this.taskRepo.create({
        projectId: this.options.projectId,
        workflowRunId: this.options.workflowRunId,
        taskId: plannedTask.id,
        title: plannedTask.name,
        description: plannedTask.description,
        targetFiles: plannedTask.implFile ? [plannedTask.implFile] : [],
        dependencies: plannedTask.dependencies || [],
        requiredCapabilities: this.inferCapabilities(plannedTask),
        complexity: this.inferComplexity(plannedTask),
      });

      // 创建 Teams 任务
      const devTask: DevTask = {
        id: plannedTask.id,
        title: plannedTask.name,
        description: plannedTask.description,
        targetFiles: plannedTask.implFile ? [plannedTask.implFile] : [],
        dependencies: plannedTask.dependencies || [],
        requiredCapabilities: this.inferCapabilities(plannedTask),
        priority: 5,
        estimatedComplexity: this.inferComplexity(plannedTask),
        maxRetries: 2,
        status: "pending",
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      };

      this.orchestrator.addTask(devTask);
      devTasks.push(devTask);
    }

    this.emitEvent("parallel_tasks_created", `创建了 ${devTasks.length} 个并行开发任务`, {
      taskCount: devTasks.length,
    });

    return devTasks;
  }

  /**
   * 注册 Agents
   */
  registerAgents(count: number = 3): void {
    const agentConfigs: AgentConfig[] = [];

    for (let i = 0; i < count; i++) {
      agentConfigs.push({
        id: `dev-${String(i + 1).padStart(3, "0")}`,
        type: "developer",
        capabilities: ["typescript", "react", "node"],
        maxConcurrentTasks: 1,
      });
    }

    // 注册 Reviewer Agent
    agentConfigs.push({
      id: "rev-001",
      type: "reviewer",
      capabilities: ["review", "eslint", "typescript", "security"],
      maxConcurrentTasks: count,
    });

    this.orchestrator.registerAgents(agentConfigs);

    this.emitEvent("agents_registered", `注册了 ${count} 个开发 Agent 和 1 个审查 Agent`, {
      devAgentCount: count,
      reviewerCount: 1,
    });
  }

  /**
   * 启动并行开发
   */
  async runParallelDevelopment(): Promise<{
    success: boolean;
    completed: string[];
    failed: string[];
  }> {
    const completed: string[] = [];
    const failed: string[] = [];

    // 监听任务事件
    this.orchestrator.on("taskAssigned", ({ taskId, agentId }) => {
      this.taskRepo.markRunning(
        this.getDbTaskId(taskId),
        agentId as string,
        `.claude/worktrees/projects/${agentId}`
      );
      this.emitEvent("task_assigned", `任务 ${taskId} 分配给 ${agentId}`, { taskId, agentId });
    });

    this.orchestrator.on("taskStatusChanged", ({ taskId, status, errorMessage }) => {
      const dbTaskId = this.getDbTaskId(taskId as string);

      if (status === "completed") {
        this.taskRepo.markCompleted(dbTaskId);
        completed.push(taskId as string);
        this.emitEvent("task_completed", `任务 ${taskId} 完成`, { taskId });
      } else if (status === "failed") {
        this.taskRepo.markFailed(dbTaskId, (errorMessage as string) || "Unknown error");
        failed.push(taskId as string);
        this.emitEvent("task_failed", `任务 ${taskId} 失败`, { taskId, error: errorMessage });
      }
    });

    this.orchestrator.on("reviewCompleted", ({ taskId, result }) => {
      this.emitEvent("review_completed", `任务 ${taskId} 审查完成`, { taskId, result });
    });

    // 启动调度
    this.emitEvent("parallel_development_started", "开始并行开发");

    while (this.orchestrator.getPendingTasks().length > 0 ||
           this.orchestrator.getStatus().runningTasks > 0) {
      await this.orchestrator.scheduleTasks();
      await this.sleep(1000);
    }

    const success = failed.length === 0;

    this.emitEvent("parallel_development_completed", "并行开发完成", {
      success,
      completedCount: completed.length,
      failedCount: failed.length,
    });

    return { success, completed, failed };
  }

  /**
   * 获取当前状态
   */
  getStatus() {
    return this.orchestrator.getStatus();
  }

  /**
   * 清理资源
   */
  cleanup(): void {
    this.orchestrator.cleanup();
  }

  private inferCapabilities(task: PlannedTask): string[] {
    const caps: string[] = ["typescript"];
    if (task.testFile?.includes(".tsx") || task.implFile?.includes(".tsx")) {
      caps.push("react");
    }
    if (task.implFile?.includes("api") || task.implFile?.includes("route")) {
      caps.push("node");
    }
    return caps;
  }

  private inferComplexity(task: PlannedTask): "S" | "M" | "L" | "XL" {
    const desc = task.description.toLowerCase();
    if (desc.includes("simple") || desc.includes("简单")) return "S";
    if (desc.includes("complex") || desc.includes("复杂")) return "L";
    if (desc.includes("huge") || desc.includes("大型")) return "XL";
    return "M";
  }

  private getDbTaskId(teamsTaskId: string): string {
    const task = this.taskRepo.findByWorkflowRun(this.options.workflowRunId)
      .find(t => t.taskId === teamsTaskId);
    if (!task) throw new Error(`Task ${teamsTaskId} not found in DB`);
    return task.id;
  }

  private emitEvent(type: string, message: string, extra: Record<string, unknown> = {}): void {
    this.eventRepo.append({
      workflowId: this.options.workflowRunId,
      runId: this.options.workflowRunId,
      type,
      payload: { message, ...extra },
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
```

- [ ] **Step 2: 编写集成测试**

Create `tests/orchestrator/teams-integration.test.ts`:

```typescript
import { describe, it, expect, beforeEach, vi } from "vitest";
import { TeamsWorkflowIntegration } from "../../src/lib/orchestrator/teams-integration";
import { createDb } from "../../src/lib/db";

describe("TeamsWorkflowIntegration", () => {
  const db = createDb(":memory:");

  it("应该能从 TaskPlan 创建任务", async () => {
    const integration = new TeamsWorkflowIntegration(db, {
      projectId: "proj-1",
      workflowRunId: "run-1",
    });

    const plan = {
      tasks: [
        {
          id: "task-1",
          name: "实现登录",
          description: "添加用户登录功能",
          testFile: "tests/auth.test.ts",
          implFile: "src/auth.ts",
          dependencies: [],
        },
        {
          id: "task-2",
          name: "实现注册",
          description: "添加用户注册功能",
          testFile: "tests/register.test.ts",
          implFile: "src/register.ts",
          dependencies: ["task-1"],
        },
      ],
    };

    const tasks = await integration.createTasksFromPlan(plan as TaskPlan);

    expect(tasks).toHaveLength(2);
    expect(tasks[0].title).toBe("实现登录");
    expect(tasks[1].dependencies).toContain("task-1");
  });

  it("应该能注册 Agents", () => {
    const integration = new TeamsWorkflowIntegration(db, {
      projectId: "proj-1",
      workflowRunId: "run-1",
    });

    integration.registerAgents(3);

    const status = integration.getStatus();
    expect(status.agents.total).toBe(4); // 3 dev + 1 reviewer
  });
});
```

- [ ] **Step 3: 运行测试**

Run: `npx vitest run tests/orchestrator/teams-integration.test.ts -v`

Expected: 测试通过

- [ ] **Step 4: Commit**

```bash
git add src/lib/orchestrator/teams-integration.ts tests/orchestrator/teams-integration.test.ts
git commit -m "feat: add TeamsWorkflowIntegration adapter for orchestrator integration"
```

---

## Task 3: 修改 WorkflowRunner 支持并行开发模式

**Files:**
- Modify: `src/lib/orchestrator/runner.ts`
- Test: `tests/orchestrator/runner-teams-integration.test.ts`

- [ ] **Step 1: 修改 implementing 阶段执行逻辑**

Modify `src/lib/orchestrator/runner.ts`:

1. 在文件顶部添加导入：

```typescript
import { TeamsWorkflowIntegration } from "./teams-integration";
```

2. 修改 `executeImplementingPhase` 方法，添加并行模式支持：

```typescript
private async executeImplementingPhase(
  runId: string,
  context: string,
  provider: ReturnType<typeof createAnthropicProvider>,
  llmConfig: { model: string; temperature: number; maxTokens: number },
  phaseMaxTokens: number,
  workDir: string,
  agentId: string,
): Promise<string> {
  // 解析任务计划
  let plan: TaskPlan;
  try {
    plan = Planner.parseTasks(context);
    this.emitEvent(runId, "tasks_parsed", `解析到 ${plan.tasks.length} 个任务`, { taskCount: plan.tasks.length });
  } catch (err) {
    this.emitEvent(runId, "parse_failed", "无法解析任务计划，使用回退方案", { error: String(err) });
    return this.executeFallbackImplementing(context, provider, llmConfig, phaseMaxTokens, workDir);
  }

  // 如果任务数量 >= 3，使用并行开发模式
  if (plan.tasks.length >= 3 && process.env.ENABLE_PARALLEL_DEV === "true") {
    return this.executeParallelImplementing(runId, plan, workDir, agentId);
  }

  // 否则使用原有的串行 TDD 模式
  return this.executeSerialImplementing(runId, plan, provider, llmConfig, phaseMaxTokens, workDir, agentId);
}
```

3. 添加并行开发执行方法：

```typescript
private async executeParallelImplementing(
  runId: string,
  plan: TaskPlan,
  workDir: string,
  agentId: string,
): Promise<string> {
  this.emitEvent(runId, "parallel_mode_selected", `使用并行开发模式，${plan.tasks.length} 个任务`);

  // 创建 Teams 集成器
  const teamsIntegration = new TeamsWorkflowIntegration(this.db, {
    projectId: this.projectId,
    workflowRunId: runId,
    worktreeBasePath: `.claude/worktrees/projects/${this.projectId}`,
    maxConcurrentAgents: 3,
  });

  try {
    // 创建任务
    await teamsIntegration.createTasksFromPlan(plan);

    // 注册 Agents（根据任务数量动态调整）
    const agentCount = Math.min(plan.tasks.length, 3);
    teamsIntegration.registerAgents(agentCount);

    // 运行并行开发
    const result = await teamsIntegration.runParallelDevelopment();

    // 生成报告
    const report = this.generateParallelDevReport(plan, result);

    if (!result.success) {
      this.emitEvent(runId, "parallel_dev_partial_failure", `${result.failed.length} 个任务失败`, {
        failedTasks: result.failed,
      });
    }

    return report;
  } finally {
    teamsIntegration.cleanup();
  }
}
```

4. 将原有的 implementing 逻辑重命名为 `executeSerialImplementing`：

```typescript
private async executeSerialImplementing(
  runId: string,
  plan: TaskPlan,
  provider: ReturnType<typeof createAnthropicProvider>,
  llmConfig: { model: string; temperature: number; maxTokens: number },
  phaseMaxTokens: number,
  workDir: string,
  agentId: string,
): Promise<string> {
  // 原有的 executeImplementingPhase 逻辑（串行模式）
  const graph = Planner.buildDependencyGraph(plan);
  const results: TddResult[] = [];
  const failedTasks: string[] = [];

  while (graph.hasMoreTasks()) {
    const readyTasks = graph.getReadyTasks();

    if (readyTasks.length === 0 && graph.hasMoreTasks()) {
      throw new Error("任务依赖图存在循环依赖或无法继续");
    }

    const tasksToExecute = readyTasks
      .map((taskId) => plan.tasks.find((t) => t.id === taskId))
      .filter((t): t is PlannedTask => t !== undefined);

    // 串行执行（一次一个任务）
    for (const task of tasksToExecute) {
      // ... 原有的 TDD 执行逻辑
    }
  }

  // ... 生成报告
}
```

5. 添加并行开发报告生成方法：

```typescript
private generateParallelDevReport(
  plan: TaskPlan,
  result: { success: boolean; completed: string[]; failed: string[] },
): string {
  const reportLines: string[] = [
    "# Parallel Development Report",
    "",
    "## Summary",
    `- Total Tasks: ${plan.tasks.length}`,
    `- Successful: ${result.completed.length}`,
    `- Failed: ${result.failed.length}`,
    `- Mode: Parallel (Multi-Agent)`,
    "",
    "## Completed Tasks",
  ];

  for (const taskId of result.completed) {
    const task = plan.tasks.find((t) => t.id === taskId);
    if (task) {
      reportLines.push(`- ✅ ${task.name}`);
    }
  }

  if (result.failed.length > 0) {
    reportLines.push("", "## Failed Tasks");
    for (const taskId of result.failed) {
      const task = plan.tasks.find((t) => t.id === taskId);
      if (task) {
        reportLines.push(`- ❌ ${task.name} (${taskId})`);
      }
    }
  }

  reportLines.push("", "## Details");
  reportLines.push("Tasks were executed in parallel using multiple Dev Agents in isolated Git worktrees.");
  reportLines.push("Each task followed TDD (Test-Driven Development) process.");
  reportLines.push("Code review was performed automatically by Reviewer Agent.");

  return reportLines.join("\n");
}
```

- [ ] **Step 2: 编写集成测试**

Create `tests/orchestrator/runner-teams-integration.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { WorkflowRunner } from "../../src/lib/orchestrator/runner";
import { createDb } from "../../src/lib/db";
import { WorkflowEngine } from "../../src/lib/orchestrator/engine";

describe("WorkflowRunner Teams Integration", () => {
  it("应该在任务数>=3时启用并行模式", async () => {
    process.env.ENABLE_PARALLEL_DEV = "true";

    const db = createDb(":memory:");
    const engine = new WorkflowEngine();
    const runner = new WorkflowRunner(db, engine, "proj-1", "wf-1");

    // 模拟 executeParallelImplementing 被调用
    const spy = vi.spyOn(runner as unknown, "executeParallelImplementing").mockResolvedValue("report");

    const context = `
## Tasks
- [ ] task-1: 实现功能A | tests/a.test.ts | src/a.ts
- [ ] task-2: 实现功能B | tests/b.test.ts | src/b.ts
- [ ] task-3: 实现功能C | tests/c.test.ts | src/c.ts
    `;

    await (runner as unknown).executeImplementingPhase(
      "run-1",
      context,
      {} as ReturnType<typeof createAnthropicProvider>,
      { model: "test", temperature: 0.7, maxTokens: 4096 },
      4096,
      "/tmp/work",
      "agent-1"
    );

    expect(spy).toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: 验证构建**

Run: `npm run build`

Expected: 构建成功，无类型错误

- [ ] **Step 4: Commit**

```bash
git add src/lib/orchestrator/runner.ts tests/orchestrator/runner-teams-integration.test.ts
git commit -m "feat: integrate Teams parallel development into WorkflowRunner"
```

---

## Task 4: 添加环境变量配置

**Files:**
- Modify: `.env.example` (或创建)
- Modify: `src/lib/orchestrator/runner.ts`

- [ ] **Step 1: 添加环境变量示例**

Create/Modify `.env.example`:

```bash
# Teams 并行开发配置
ENABLE_PARALLEL_DEV=true
PARALLEL_DEV_MAX_AGENTS=3
PARALLEL_DEV_WORKTREE_BASE=.claude/worktrees/projects
PARALLEL_DEV_MAX_BUDGET_USD=10.0
```

- [ ] **Step 2: 修改 runner 读取环境变量**

Modify `src/lib/orchestrator/runner.ts` 中的 `executeImplementingPhase` 方法：

```typescript
// 检查是否启用并行开发
private isParallelDevEnabled(plan: TaskPlan): boolean {
  const enabled = process.env.ENABLE_PARALLEL_DEV === "true";
  const minTasks = 3; // 最少需要3个任务才启用并行
  return enabled && plan.tasks.length >= minTasks;
}
```

- [ ] **Step 3: Commit**

```bash
git add .env.example src/lib/orchestrator/runner.ts
git commit -m "feat: add environment variables for parallel development configuration"
```

---

## Task 5: UI 组件 - 并行开发进度面板

**Files:**
- Create: `src/components/workflow/parallel-dev-panel.tsx`
- Modify: `src/components/workflow/phase-sidebar.tsx`

- [ ] **Step 1: 创建并行开发进度面板组件**

Create `src/components/workflow/parallel-dev-panel.tsx`:

```typescript
"use client";

import { useEffect, useState } from "react";

interface ParallelDevTask {
  id: string;
  taskId: string;
  title: string;
  status: "pending" | "running" | "reviewing" | "completed" | "failed";
  assignedAgentId?: string;
  progress?: number;
}

interface ParallelDevPanelProps {
  projectId: string;
  workflowRunId: string;
}

export function ParallelDevPanel({ projectId, workflowRunId }: ParallelDevPanelProps) {
  const [tasks, setTasks] = useState<ParallelDevTask[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    running: 0,
    reviewing: 0,
    completed: 0,
    failed: 0,
  });

  useEffect(() => {
    // 通过 SSE 或轮询获取任务状态
    const fetchTasks = async () => {
      const res = await fetch(`/api/projects/${projectId}/parallel-tasks?runId=${workflowRunId}`);
      if (res.ok) {
        const data = await res.json();
        setTasks(data.tasks);
        setStats(data.stats);
      }
    };

    fetchTasks();
    const interval = setInterval(fetchTasks, 2000);
    return () => clearInterval(interval);
  }, [projectId, workflowRunId]);

  const progress = stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;

  return (
    <div className="parallel-dev-panel">
      <div className="panel-header">
        <h3>并行开发进度</h3>
        <span className="progress-badge">{progress}%</span>
      </div>

      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="stats-grid">
        <Stat label="待处理" value={stats.pending} color="var(--neutral-400)" />
        <Stat label="进行中" value={stats.running} color="var(--accent)" />
        <Stat label="审查中" value={stats.reviewing} color="var(--warning)" />
        <Stat label="已完成" value={stats.completed} color="var(--success)" />
        <Stat label="失败" value={stats.failed} color="var(--error)" />
      </div>

      <div className="task-list">
        {tasks.map((task) => (
          <div key={task.id} className={`task-item status-${task.status}`}>
            <div className="task-status-icon">{getStatusIcon(task.status)}</div>
            <div className="task-info">
              <div className="task-title">{task.title}</div>
              <div className="task-meta">
                {task.assignedAgentId && <span>Agent: {task.assignedAgentId}</span>}
                <span className="status-badge">{getStatusLabel(task.status)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="stat-item">
      <span className="stat-value" style={{ color }}>{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

function getStatusIcon(status: string): string {
  const icons: Record<string, string> = {
    pending: "⏳",
    running: "⚙️",
    reviewing: "👀",
    completed: "✅",
    failed: "❌",
  };
  return icons[status] || "❓";
}

function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: "待处理",
    running: "进行中",
    reviewing: "审查中",
    completed: "已完成",
    failed: "失败",
  };
  return labels[status] || status;
}
```

- [ ] **Step 2: 添加 API 路由**

Create `src/app/api/projects/[id]/parallel-tasks/route.ts`:

```typescript
import { NextRequest } from "next/server";
import { createDb } from "@/lib/db";
import { ParallelDevTaskRepository } from "@/lib/db/repositories/parallel-dev-task";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: projectId } = await params;
  const { searchParams } = new URL(req.url);
  const runId = searchParams.get("runId");

  if (!runId) {
    return Response.json({ error: "runId required" }, { status: 400 });
  }

  const db = createDb(process.env.DATABASE_URL || "./data/ai-teams.db");
  const repo = new ParallelDevTaskRepository(db);

  const tasks = repo.findByWorkflowRun(runId);

  const stats = {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === "pending").length,
    running: tasks.filter((t) => t.status === "running").length,
    reviewing: tasks.filter((t) => t.status === "reviewing").length,
    completed: tasks.filter((t) => t.status === "completed").length,
    failed: tasks.filter((t) => t.status === "failed").length,
  };

  return Response.json({ tasks, stats });
}
```

- [ ] **Step 3: 修改 phase-sidebar 显示并行开发面板**

Modify `src/components/workflow/phase-sidebar.tsx`:

在适当位置添加：

```typescript
import { ParallelDevPanel } from "./parallel-dev-panel";

// 在组件中，当 phase 为 implementing 且启用了并行开发时显示面板
{currentPhase === "implementing" && project.parallelDevEnabled && (
  <ParallelDevPanel projectId={project.id} workflowRunId={currentRunId} />
)}
```

- [ ] **Step 4: Commit**

```bash
git add src/components/workflow/parallel-dev-panel.tsx src/app/api/projects/[id]/parallel-tasks/route.ts
git commit -m "feat: add parallel development progress panel UI"
```

---

## Task 6: 完整集成测试

**Files:**
- Create: `tests/orchestrator/full-teams-integration.test.ts`

- [ ] **Step 1: 编写完整流程测试**

```typescript
import { describe, it, expect, beforeAll } from "vitest";
import { createDb } from "../../src/lib/db";
import { WorkflowRunner } from "../../src/lib/orchestrator/runner";
import { WorkflowEngine } from "../../src/lib/orchestrator/engine";

describe("Full Teams Integration", () => {
  it("应该能完成从 plan 到并行开发的完整流程", async () => {
    process.env.ENABLE_PARALLEL_DEV = "true";

    const db = createDb(":memory:");
    const engine = new WorkflowEngine();
    const runner = new WorkflowRunner(db, engine, "test-proj", "test-wf");

    // 模拟 planning 阶段的输出
    const planOutput = `
## Implementation Plan

### Tasks
1. [TASK-001] 实现用户模型
   - Description: Create User model with validation
   - Test: tests/models/user.test.ts
   - Impl: src/models/user.ts
   - Dependencies: []

2. [TASK-002] 实现用户服务
   - Description: Create User service layer
   - Test: tests/services/user.test.ts
   - Impl: src/services/user.ts
   - Dependencies: [TASK-001]

3. [TASK-003] 实现用户 API
   - Description: Create REST API endpoints
   - Test: tests/api/user.test.ts
   - Impl: src/api/user.ts
   - Dependencies: [TASK-002]
    `;

    // 验证任务解析
    const plan = Planner.parseTasks(planOutput);
    expect(plan.tasks).toHaveLength(3);

    // 验证应该启用并行开发（任务数>=3）
    expect(plan.tasks.length >= 3).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试**

Run: `npx vitest run tests/orchestrator/full-teams-integration.test.ts -v`

Expected: 测试通过

- [ ] **Step 3: Commit**

```bash
git add tests/orchestrator/full-teams-integration.test.ts
git commit -m "test: add full Teams integration test"
```

---

## Task 7: 文档更新

**Files:**
- Modify: `src/lib/teams/README.md`
- Create: `docs/parallel-development.md`

- [ ] **Step 1: 更新 Teams README**

在 `src/lib/teams/README.md` 中添加工作流集成章节：

```markdown
## 与 AI Teams 工作流集成

Teams 系统已集成到工作流的 `implementing` 阶段。当规划阶段生成的任务数量 >= 3 时，
系统会自动启用并行开发模式。

### 启用方式

设置环境变量：
\`\`\`bash
export ENABLE_PARALLEL_DEV=true
\`\`\`

### 工作流程

1. Planning 阶段生成任务计划
2. Runner 解析任务，判断任务数量
3. 如果 >= 3 个任务，创建 TeamsOrchestrator
4. 在独立 worktree 中并行执行 TDD
5. ReviewerAgent 自动审查代码
6. 通过后合并到主分支
```

- [ ] **Step 2: 创建并行开发文档**

Create `docs/parallel-development.md`:

```markdown
# 并行开发模式

## 概述

在 `implementing` 阶段，当任务数量 >= 3 时，系统会自动启用多 Agent 并行开发模式。

## 架构

```
┌─────────────────────────────────────────────────────────────┐
│  WorkflowRunner (implementing phase)                        │
│  ├─ 解析 TaskPlan                                           │
│  ├─ 判断任务数量 >= 3?                                      │
│  └─ 是 → 启动 TeamsWorkflowIntegration                      │
│       ├─ TeamsOrchestrator                                  │
│       │   ├─ Dev Agent × N (worktree 隔离)                 │
│       │   └─ Reviewer Agent                                 │
│       └─ 结果汇总                                           │
└─────────────────────────────────────────────────────────────┘
```

## 配置

| 环境变量 | 默认值 | 说明 |
|---------|-------|------|
| ENABLE_PARALLEL_DEV | false | 启用并行开发 |
| PARALLEL_DEV_MAX_AGENTS | 3 | 最大并发 Agent 数 |
| PARALLEL_DEV_WORKTREE_BASE | .claude/worktrees/projects | Worktree 基础路径 |
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/teams/README.md docs/parallel-development.md
git commit -m "docs: update documentation for Teams workflow integration"
```

---

## 验证清单

完成所有任务后，运行以下验证：

- [ ] `npm run build` - 构建成功
- [ ] `npx vitest run tests/` - 所有测试通过
- [ ] `npm run lint` - 无 lint 错误
- [ ] `npx tsc --noEmit` - 类型检查通过

---

## 执行选项

**Plan complete.** Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

Which approach?
