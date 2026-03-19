# AI Teams Phase 1: 项目脚手架 + 数据层 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 搭建 Next.js 项目基础结构，实现 SQLite 数据层（Drizzle ORM），包含所有核心数据模型的 CRUD 操作。

**Architecture:** Next.js App Router 单体应用，Drizzle ORM + better-sqlite3 做数据持久化，所有模型定义在 `src/lib/db/` 下，通过 repository 模式封装查询。

**Tech Stack:** Next.js 14, TypeScript, Drizzle ORM, better-sqlite3, Vitest

---

## 文件结构

```
ai-teams/
├── package.json
├── tsconfig.json
├── next.config.ts
├── drizzle.config.ts
├── docker-compose.yml
├── Dockerfile
├── .gitignore
├── src/
│   ├── app/
│   │   ├── layout.tsx              # Root layout
│   │   └── page.tsx                # 首页占位
│   ├── lib/
│   │   └── db/
│   │       ├── index.ts            # DB 连接单例
│   │       ├── schema.ts           # Drizzle schema（所有表）
│   │       ├── migrate.ts          # 迁移执行器
│   │       └── repositories/
│   │           ├── project.ts      # Project CRUD
│   │           ├── workflow.ts     # Workflow + WorkflowNode + WorkflowEdge CRUD
│   │           ├── agent.ts        # Agent CRUD
│   │           ├── task.ts         # Task CRUD
│   │           ├── artifact.ts     # Artifact CRUD
│   │           ├── gate.ts         # Gate CRUD
│   │           ├── workflow-run.ts # WorkflowRun CRUD
│   │           ├── message.ts      # Message CRUD
│   │           └── event.ts        # WorkflowEvent append + query
│   └── types/
│       └── index.ts                # 共享 TypeScript 类型
├── tests/
│   └── lib/
│       └── db/
│           ├── repositories/
│           │   ├── project.test.ts
│           │   ├── workflow.test.ts
│           │   ├── agent.test.ts
│           │   ├── task.test.ts
│           │   ├── artifact.test.ts
│           │   ├── gate.test.ts
│           │   ├── workflow-run.test.ts
│           │   ├── message.test.ts
│           │   └── event.test.ts
│           └── helpers.ts          # 测试辅助（内存 DB）
├── data/                           # SQLite 数据目录（gitignored）
└── drizzle/                        # 迁移文件目录
```

---

### Task 1: 项目初始化

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `next.config.ts`
- Create: `.gitignore`
- Create: `src/app/layout.tsx`
- Create: `src/app/page.tsx`

- [ ] **Step 1: 初始化 Next.js 项目**

```bash
cd /opt/ai-teams && npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --no-turbopack
```

- [ ] **Step 2: 安装数据层依赖**

```bash
npm install drizzle-orm better-sqlite3 uuid
npm install -D drizzle-kit @types/better-sqlite3 @types/uuid vitest @vitejs/plugin-react
```

- [ ] **Step 3: 创建 vitest 配置**

Create: `vitest.config.ts`

```typescript
import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

- [ ] **Step 4: 创建 drizzle 配置**

Create: `drizzle.config.ts`

```typescript
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.DATABASE_URL || "./data/ai-teams.db",
  },
});
```

- [ ] **Step 5: 更新 .gitignore**

Append to `.gitignore`:

```
data/
```

- [ ] **Step 6: 验证项目构建**

Run: `npx next build`
Expected: 构建成功，无错误

- [ ] **Step 7: 提交**

```bash
git init && git add -A && git commit -m "feat: initialize Next.js project with data layer dependencies"
```

---

### Task 2: Drizzle Schema 定义

**Files:**
- Create: `src/lib/db/schema.ts`
- Create: `src/types/index.ts`

- [ ] **Step 1: 写 schema 测试**

Create: `tests/lib/db/schema.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import * as schema from "@/lib/db/schema";

describe("schema", () => {
  it("exports all required tables", () => {
    expect(schema.projects).toBeDefined();
    expect(schema.workflows).toBeDefined();
    expect(schema.workflowNodes).toBeDefined();
    expect(schema.workflowEdges).toBeDefined();
    expect(schema.agents).toBeDefined();
    expect(schema.tasks).toBeDefined();
    expect(schema.artifacts).toBeDefined();
    expect(schema.gates).toBeDefined();
    expect(schema.workflowRuns).toBeDefined();
    expect(schema.messages).toBeDefined();
    expect(schema.workflowEvents).toBeDefined();
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/schema.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: 实现 schema**

Create: `src/lib/db/schema.ts`

```typescript
import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  phase: text("phase", { enum: ["brainstorming", "planning", "implementing", "finishing"] }).notNull().default("brainstorming"),
  workflowId: text("workflow_id"),
  sandboxId: text("sandbox_id"),
  config: text("config", { mode: "json" }).notNull().default("{}"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const workflows = sqliteTable("workflows", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  status: text("status", { enum: ["idle", "running", "paused", "completed", "failed"] }).notNull().default("idle"),
  template: text("template"),
});

export const workflowNodes = sqliteTable("workflow_nodes", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  type: text("type", { enum: ["phase", "task", "gate"] }).notNull(),
  positionX: real("position_x").notNull().default(0),
  positionY: real("position_y").notNull().default(0),
  data: text("data", { mode: "json" }).notNull().default("{}"),
});

export const workflowEdges = sqliteTable("workflow_edges", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  source: text("source").notNull(),
  target: text("target").notNull(),
  type: text("type", { enum: ["sequence", "conditional", "loop"] }).notNull().default("sequence"),
  condition: text("condition"),
});

export const agents = sqliteTable("agents", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  systemPrompt: text("system_prompt").notNull().default(""),
  tools: text("tools", { mode: "json" }).notNull().default("[]"),
  llmConfig: text("llm_config", { mode: "json" }).notNull().default("{}"),
  status: text("status", { enum: ["idle", "running", "waiting", "error"] }).notNull().default("idle"),
  processId: integer("process_id"),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  agentId: text("agent_id").references(() => agents.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  steps: text("steps", { mode: "json" }).notNull().default("[]"),
  dependsOn: text("depends_on", { mode: "json" }).notNull().default("[]"),
  inputArtifacts: text("input_artifacts", { mode: "json" }).notNull().default("[]"),
  outputArtifacts: text("output_artifacts", { mode: "json" }).notNull().default("[]"),
  status: text("status", { enum: ["pending", "running", "reviewing", "completed", "failed"] }).notNull().default("pending"),
  reviews: text("reviews", { mode: "json" }).notNull().default("[]"),
});

export const artifacts = sqliteTable("artifacts", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  type: text("type", { enum: ["spec", "plan", "code", "test", "review", "report"] }).notNull(),
  name: text("name").notNull(),
  content: text("content").notNull().default(""),
  contentRef: text("content_ref"),
  producedBy: text("produced_by"),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
});

export const gates = sqliteTable("gates", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  name: text("name").notNull(),
  type: text("type", { enum: ["auto", "human", "hybrid"] }).notNull(),
  conditions: text("conditions", { mode: "json" }).notNull().default("[]"),
  status: text("status", { enum: ["pending", "passed", "failed", "waiting_human"] }).notNull().default("pending"),
  fromPhase: text("from_phase").notNull(),
  toPhase: text("to_phase").notNull(),
});

export const workflowRuns = sqliteTable("workflow_runs", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  status: text("status", { enum: ["running", "paused", "completed", "failed"] }).notNull().default("running"),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
});

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  agentId: text("agent_id").notNull().references(() => agents.id),
  runId: text("run_id").notNull().references(() => workflowRuns.id),
  role: text("role", { enum: ["system", "assistant", "user", "tool"] }).notNull(),
  content: text("content").notNull(),
  toolCalls: text("tool_calls", { mode: "json" }),
  tokenCount: integer("token_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const workflowEvents = sqliteTable("workflow_events", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  runId: text("run_id").references(() => workflowRuns.id),
  type: text("type").notNull(),
  payload: text("payload", { mode: "json" }).notNull().default("{}"),
  timestamp: text("timestamp").notNull(),
});
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/schema.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: define Drizzle schema for all data models"
```

---

### Task 3: 数据库连接 + 迁移

**Files:**
- Create: `src/lib/db/index.ts`
- Create: `src/lib/db/migrate.ts`
- Create: `tests/lib/db/helpers.ts`

- [ ] **Step 1: 写连接测试**

Create: `tests/lib/db/connection.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { createDb } from "@/lib/db";

describe("database connection", () => {
  it("creates an in-memory database", () => {
    const db = createDb(":memory:");
    expect(db).toBeDefined();
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/connection.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: 实现数据库连接**

Create: `src/lib/db/index.ts`

```typescript
import Database from "better-sqlite3";
import { drizzle, BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type DB = BetterSQLite3Database<typeof schema>;

let _db: DB | null = null;

export function createDb(url: string): DB {
  const sqlite = new Database(url);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

export function getDb(): DB {
  if (!_db) {
    const url = process.env.DATABASE_URL || "./data/ai-teams.db";
    _db = createDb(url);
  }
  return _db;
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/connection.test.ts`
Expected: PASS

- [ ] **Step 5: 生成初始迁移**

Run: `npx drizzle-kit generate`
Expected: 迁移文件生成在 `drizzle/` 目录

- [ ] **Step 6: 创建测试辅助**

Create: `tests/lib/db/helpers.ts`

```typescript
import { createDb, DB } from "@/lib/db";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

export function createTestDb(): DB {
  const db = createDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  return db;
}
```

- [ ] **Step 7: 创建迁移执行器**

Create: `src/lib/db/migrate.ts`

```typescript
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "./index";

export function runMigrations() {
  const db = getDb();
  migrate(db, { migrationsFolder: "./drizzle" });
}
```

- [ ] **Step 8: 运行 schema 集成测试**

Create: `tests/lib/db/schema-integration.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { createTestDb } from "./helpers";
import * as schema from "@/lib/db/schema";

describe("schema integration", () => {
  it("creates tables and inserts a project", () => {
    const db = createTestDb();
    db.insert(schema.projects).values({
      id: "test-1",
      name: "Test",
      description: "",
      phase: "brainstorming",
      config: ,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).run();
    const result = db.select().from(schema.projects).all();
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Test");
  });
});
```

Run: `npx vitest run tests/lib/db/schema-integration.test.ts`
Expected: PASS

- [ ] **Step 9: 提交**

```bash
git add -A && git commit -m "feat: add database connection, migration, and test helpers"
```

---

### Task 4: Project Repository

**Files:**
- Create: `src/lib/db/repositories/project.ts`
- Create: `tests/lib/db/repositories/project.test.ts`

- [ ] **Step 1: 写 Project CRUD 测试**

Create: `tests/lib/db/repositories/project.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { DB } from "@/lib/db";

describe("ProjectRepository", () => {
  let db: DB;
  let repo: ProjectRepository;

  beforeEach(() => {
    db = createTestDb();
    repo = new ProjectRepository(db);
  });

  it("creates and retrieves a project", () => {
    const project = repo.create({ name: "Test Project", description: "A test" });
    expect(project.id).toBeDefined();
    expect(project.name).toBe("Test Project");
    expect(project.phase).toBe("brainstorming");

    const found = repo.findById(project.id);
    expect(found).toEqual(project);
  });

  it("lists all projects", () => {
    repo.create({ name: "P1", description: "" });
    repo.create({ name: "P2", description: "" });
    const all = repo.findAll();
    expect(all).toHaveLength(2);
  });

  it("updates a project", () => {
    const project = repo.create({ name: "Old", description: "" });
    const updated = repo.update(project.id, { name: "New", phase: "planning" });
    expect(updated.name).toBe("New");
    expect(updated.phase).toBe("planning");
  });

  it("deletes a project", () => {
    const project = repo.create({ name: "ToDelete", description: "" });
    repo.delete(project.id);
    expect(repo.findById(project.id)).toBeUndefined();
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/project.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: 实现 Project Repository**

Create: `src/lib/db/repositories/project.ts`

```typescript
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { projects } from "../schema";

interface CreateProjectInput {
  name: string;
  description: string;
}

interface UpdateProjectInput {
  name?: string;
  description?: string;
  phase?: "brainstorming" | "planning" | "implementing" | "finishing";
  workflowId?: string;
  sandboxId?: string | null;
  config?: Record<string, unknown>;
}

export class ProjectRepository {
  constructor(private db: DB) {}

  create(input: CreateProjectInput) {
    const now = new Date().toISOString();
    const id = uuid();
    this.db.insert(projects).values({
      id,
      name: input.name,
      description: input.description,
      phase: "brainstorming",
      config: {},
      createdAt: now,
      updatedAt: now,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(projects).where(eq(projects.id, id)).get();
  }

  findAll() {
    return this.db.select().from(projects).all();
  }

  update(id: string, input: UpdateProjectInput) {
    const now = new Date().toISOString();
    this.db.update(projects)
      .set({ ...input, updatedAt: now })
      .where(eq(projects.id, id))
      .run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(projects).where(eq(projects.id, id)).run();
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/project.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Project repository with CRUD operations"
```

---

### Task 5: Workflow Repository

**Files:**
- Create: `src/lib/db/repositories/workflow.ts`
- Create: `tests/lib/db/repositories/workflow.test.ts`

- [ ] **Step 1: 写 Workflow CRUD 测试**

Create: `tests/lib/db/repositories/workflow.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { DB } from "@/lib/db";

describe("WorkflowRepository", () => {
  let db: DB;
  let projectRepo: ProjectRepository;
  let repo: WorkflowRepository;
  let projectId: string;

  beforeEach(() => {
    db = createTestDb();
    projectRepo = new ProjectRepository(db);
    repo = new WorkflowRepository(db);
    const project = projectRepo.create({ name: "Test", description: "" });
    projectId = project.id;
  });

  it("creates a workflow with nodes and edges", () => {
    const wf = repo.create({ projectId });
    expect(wf.id).toBeDefined();
    expect(wf.status).toBe("idle");

    const node = repo.addNode(wf.id, {
      type: "phase",
      positionX: 0,
      positionY: 0,
      data: { phase: "brainstorming", label: "头脑风暴", description: "" },
    });
    expect(node.id).toBeDefined();

    const node2 = repo.addNode(wf.id, {
      type: "phase",
      positionX: 200,
      positionY: 0,
      data: { phase: "planning", label: "规划", description: "" },
    });

    const edge = repo.addEdge(wf.id, {
      source: node.id,
      target: node2.id,
      type: "sequence",
    });
    expect(edge.id).toBeDefined();
  });

  it("retrieves workflow with nodes and edges", () => {
    const wf = repo.create({ projectId });
    repo.addNode(wf.id, { type: "phase", positionX: 0, positionY: 0, data: {} });
    repo.addNode(wf.id, { type: "task", positionX: 100, positionY: 0, data: {} });

    const full = repo.findByIdWithGraph(wf.id);
    expect(full).toBeDefined();
    expect(full!.nodes).toHaveLength(2);
  });

  it("updates workflow status", () => {
    const wf = repo.create({ projectId });
    const updated = repo.updateStatus(wf.id, "running");
    expect(updated.status).toBe("running");
  });

  it("deletes a workflow and its nodes/edges", () => {
    const wf = repo.create({ projectId });
    repo.addNode(wf.id, { type: "phase", positionX: 0, positionY: 0, data: {} });
    repo.delete(wf.id);
    expect(repo.findById(wf.id)).toBeUndefined();
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/workflow.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: 实现 Workflow Repository**

Create: `src/lib/db/repositories/workflow.ts`

```typescript
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { workflows, workflowNodes, workflowEdges } from "../schema";

interface CreateWorkflowInput {
  projectId: string;
  template?: string;
}

interface AddNodeInput {
  type: "phase" | "task" | "gate";
  positionX: number;
  positionY: number;
  data: Record<string, unknown>;
}

interface AddEdgeInput {
  source: string;
  target: string;
  type: "sequence" | "conditional" | "loop";
  condition?: string;
}

export class WorkflowRepository {
  constructor(private db: DB) {}
  create(input: CreateWorkflowInput) {
    const id = uuid();
    this.db.insert(workflows).values({
      id,
      projectId: input.projectId,
      status: "idle",
      template: input.template || null,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(workflows).where(eq(workflows.id, id)).get();
  }

  findByIdWithGraph(id: string) {
    const wf = this.findById(id);
    if (!wf) return undefined;
    const nodes = this.db.select().from(workflowNodes).where(eq(workflowNodes.workflowId, id)).all();
    const edges = this.db.select().from(workflowEdges).where(eq(workflowEdges.workflowId, id)).all();
    return { ...wf, nodes, edges };
  }

  addNode(workflowId: string, input: AddNodeInput) {
    const id = uuid();
    this.db.insert(workflowNodes).values({
      id,
      workflowId,
      type: input.type,
      positionX: input.positionX,
      positionY: input.positionY,
      data: input.data,
    }).run();
    return this.db.select().from(workflowNodes).where(eq(workflowNodes.id, id)).get()!;
  }

  addEdge(workflowId: string, input: AddEdgeInput) {
    const id = uuid();
    this.db.insert(workflowEdges).values({
      id,
      workflowId,
      source: input.source,
      target: input.target,
      type: input.type,
      condition: input.condition || null,
    }).run();
    return this.db.select().from(workflowEdges).where(eq(workflowEdges.id, id)).get()!;
  }

  updateStatus(id: string, status: "idle" | "running" | "paused" | "completed" | "failed") {
    this.db.update(workflows).set({ status }).where(eq(workflows.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(workflowEdges).where(eq(workflowEdges.workflowId, id)).run();
    this.db.delete(workflowNodes).where(eq(workflowNodes.workflowId, id)).run();
    this.db.delete(workflows).where(eq(workflows.id, id)).run();
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/workflow.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Workflow repository with node/edge graph operations"
```

---

### Task 6: Agent Repository

**Files:**
- Create: `src/lib/db/repositories/agent.ts`
- Create: `tests/lib/db/repositories/agent.test.ts`

- [ ] **Step 1: 写 Agent CRUD 测试**

Create: `tests/lib/db/repositories/agent.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { AgentRepository } from "@/lib/db/repositories/agent";
import { DB } from "@/lib/db";

describe("AgentRepository", () => {
  let db: DB;
  let repo: AgentRepository;

  beforeEach(() => {
    db = createTestDb();
    repo = new AgentRepository(db);
  });

  it("creates and retrieves an agent", () => {
    const agent = repo.create({
      name: "工程师",
      role: "编写代码",
      systemPrompt: "You are a software engineer.",
      llmConfig: { provider: "anthropic", model: "claude-sonnet-4-6", temperature: 0.7, maxTokens: 4096 },
    });
    expect(agent.name).toBe("工程师");
    const found = repo.findById(agent.id);
    expect(found).toEqual(agent);
  });

  it("updates agent status", () => {
    const agent = repo.create({ name: "A", role: "", systemPrompt: "", llmConfig: {} });
    const updated = repo.updateStatus(agent.id, "running", 12345);
    expect(updated.status).toBe("running");
    expect(updated.processId).toBe(12345);
  });

  it("lists all agents", () => {
    repo.create({ name: "A1", role: "", systemPrompt: "", llmConfig: {} });
    repo.create({ name: "A2", role: "", systemPrompt: "", llmConfig: {} });
    expect(repo.findAll()).toHaveLength(2);
  });

  it("deletes an agent", () => {
    const agent = repo.create({ name: "A", role: "", systemPrompt: "", llmConfig: {} });
    repo.delete(agent.id);
    expect(repo.findById(agent.id)).toBeUndefined();
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/agent.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 Agent Repository**

Create: `src/lib/db/repositories/agent.ts`

```typescript
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { agents } from "../schema";

interface CreateAgentInput {
  name: string;
  role: string;
  systemPrompt: string;
  llmConfig: Record<string, unknown>;
  tools?: unknown[];
}

export class AgentRepository {
  constructor(private db: DB) {}

  create(input: CreateAgentInput) {
    const id = uuid();
    this.db.insert(agents).values({
      id,
      name: input.name,
      role: input.role,
      systemPrompt: input.systemPrompt,
      tools: input.tools || [],
      llmConfig: input.llmConfig,
      status: "idle",
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(agents).where(eq(agents.id, id)).get();
  }

  findAll() {
    return this.db.select().from(agents).all();
  }

  updateStatus(id: string, status: string, processId?: number | null) {
    this.db.update(agents)
      .set({ status, processId: processId ?? null })
      .where(eq(agents.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(agents).where(eq(agents.id, id)).run();
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/agent.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Agent repository"
```

---

### Task 7: Task Repository

**Files:**
- Create: `src/lib/db/repositories/task.ts`
- Create: `tests/lib/db/repositories/task.test.ts`

- [ ] **Step 1: 写 Task CRUD 测试**

Create: `tests/lib/db/repositories/task.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { TaskRepository } from "@/lib/db/repositories/task";
import { DB } from "@/lib/db";

describe("TaskRepository", () => {
  let db: DB;
  let repo: TaskRepository;
  let workflowId: string;

  beforeEach(() => {
    db = createTestDb();
    const projectRepo = new ProjectRepository(db);
    const wfRepo = new WorkflowRepository(db);
    const project = projectRepo.create({ name: "P", description: "" });
    const wf = wfRepo.create({ projectId: project.id });
    workflowId = wf.id;
    repo = new TaskRepository(db);
  });

  it("creates a task with dependencies", () => {
    const t1 = repo.create({ workflowId, title: "Task 1", description: "First" });
    const t2 = repo.create({ workflowId, title: "Task 2", description: "Second", dependsOn: [t1.id] });
    expect(t2.dependsOn).toEqual([t1.id]);
  });

  it("finds ready tasks (no unmet dependencies)", () => {
    const t1 = repo.create({ workflowId, title: "T1", description: "" });
    repo.create({ workflowId, title: "T2", description: "", dependsOn: [t1.id] });
    const ready = repo.findReady(workflowId);
    expect(ready).toHaveLength(1);
    expect(ready[0].id).toBe(t1.id);
  });

  it("updates task status", () => {
    const t = repo.create({ workflowId, title: "T", description: "" });
    const updated = repo.updateStatus(t.id, "running");
    expect(updated.status).toBe("running");
  });

  it("finds tasks by workflow", () => {
    repo.create({ workflowId, title: "T1", description: "" });
    repo.create({ workflowId, title: "T2", description: "" });
    expect(repo.findByWorkflow(workflowId)).toHaveLength(2);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/task.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 Task Repository**

Create: `src/lib/db/repositories/task.ts`

```typescript
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { tasks } from "../schema";

interface CreateTaskInput {
  workflowId: string;
  title: string;
  description: string;
  agentId?: string;
  dependsOn?: string[];
  steps?: unknown[];
}

export class TaskRepository {
  constructor(private db: DB) {}

  create(input: CreateTaskInput) {
    const id = uuid();
    this.db.insert(tasks).values({
      id,
      workflowId: input.workflowId,
      title: input.title,
      description: input.description,
      agentId: input.agentId || null,
      dependsOn: input.dependsOn || [],
      steps: input.steps || [],
      status: "pending",
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(tasks).where(eq(tasks.id, id)).get();
  }

  findByWorkflow(workflowId: string) {
    return this.db.select().from(tasks).where(eq(tasks.workflowId, workflowId)).all();
  }

  findReady(workflowId: string) {
    const all = this.findByWorkflow(workflowId);
    const completedIds = new Set(all.filter(t => t.status === "completed").map(t => t.id));
    return all.filter(t => {
      if (t.status !== "pending") return false;
      const deps = (t.dependsOn as string[]) || [];
      return deps.every(d => completedIds.has(d));
    });
  }

  updateStatus(id: string, status: string) {
    this.db.update(tasks).set({ status }).where(eq(tasks.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(tasks).where(eq(tasks.id, id)).run();
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/task.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Task repository with dependency-aware scheduling"
```

---

### Task 8: Artifact Repository

**Files:**
- Create: `src/lib/db/repositories/artifact.ts`
- Create: `tests/lib/db/repositories/artifact.test.ts`

- [ ] **Step 1: 写 Artifact CRUD 测试**

Create: `tests/lib/db/repositories/artifact.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";
import { DB } from "@/lib/db";

describe("ArtifactRepository", () => {
  let db: DB;
  let repo: ArtifactRepository;
  let projectId: string;

  beforeEach(() => {
    db = createTestDb();
    const projectRepo = new ProjectRepository(db);
    const project = projectRepo.create({ name: "P", description: "" });
    projectId = project.id;
    repo = new ArtifactRepository(db);
  });

  it("creates a document artifact with inline content", () => {
    const a = repo.create({ projectId, type: "spec", name: "PRD.md", content: "# PRD" });
    expect(a.content).toBe("# PRD");
    expect(a.contentRef).toBeNull();
  });

  it("creates a code artifact with file reference", () => {
    const a = repo.create({ projectId, type: "code", name: "index.ts", contentRef: "/sandbox/src/index.ts" });
    expect(a.contentRef).toBe("/sandbox/src/index.ts");
  });

  it("finds artifacts by project and type", () => {
    repo.create({ projectId, type: "spec", name: "A", content: "" });
    repo.create({ projectId, type: "code", name: "B", contentRef: "/x" });
    expect(repo.findByProject(projectId)).toHaveLength(2);
    expect(repo.findByProjectAndType(projectId, "spec")).toHaveLength(1);
  });

  it("increments version on update", () => {
    const a = repo.create({ projectId, type: "spec", name: "A", content: "v1" });
    const updated = repo.updateContent(a.id, "v2");
    expect(updated.version).toBe(2);
    expect(updated.content).toBe("v2");
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/artifact.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 Artifact Repository**

Create: `src/lib/db/repositories/artifact.ts`

```typescript
import { eq, and } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { artifacts } from "../schema";

interface CreateArtifactInput {
  projectId: string;
  type: "spec" | "plan" | "code" | "test" | "review" | "report";
  name: string;
  content?: string;
  contentRef?: string;
  producedBy?: string;
}

export class ArtifactRepository {
  constructor(private db: DB) {}

  create(input: CreateArtifactInput) {
    const id = uuid();
    const now = new Date().toISOString();
    this.db.insert(artifacts).values({
      id,
      projectId: input.projectId,
      type: input.type,
      name: input.name,
      content: input.content || "",
      contentRef: input.contentRef || null,
      producedBy: input.producedBy || null,
      version: 1,
      createdAt: now,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(artifacts).where(eq(artifacts.id, id)).get();
  }

  findByProject(projectId: string) {
    return this.db.select().from(artifacts).where(eq(artifacts.projectId, projectId)).all();
  }

  findByProjectAndType(projectId: string, type: string) {
    return this.db.select().from(artifacts)
      .where(and(eq(artifacts.projectId, projectId), eq(artifacts.type, type))).all();
  }

  updateContent(id: string, content: string) {
    const current = this.findById(id);
    if (!current) throw new Error(`Artifact ${id} not found`);
    this.db.update(artifacts)
      .set({ content, version: current.version + 1 })
      .where(eq(artifacts.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(artifacts).where(eq(artifacts.id, id)).run();
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/artifact.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Artifact repository with versioning"
```

---

### Task 9: Gate Repository

**Files:**
- Create: `src/lib/db/repositories/gate.ts`
- Create: `tests/lib/db/repositories/gate.test.ts`

- [ ] **Step 1: 写 Gate 测试**

Create: `tests/lib/db/repositories/gate.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { GateRepository } from "@/lib/db/repositories/gate";
import { DB } from "@/lib/db";

describe("GateRepository", () => {
  let db: DB;
  let repo: GateRepository;
  let workflowId: string;

  beforeEach(() => {
    db = createTestDb();
    const pRepo = new ProjectRepository(db);
    const wRepo = new WorkflowRepository(db);
    const p = pRepo.create({ name: "P", description: "" });
    const w = wRepo.create({ projectId: p.id });
    workflowId = w.id;
    repo = new GateRepository(db);
  });

  it("creates and checks a gate", () => {
    const g = repo.create({
      workflowId,
      name: "设计审查",
      type: "hybrid",
      fromPhase: "brainstorming",
      toPhase: "planning",
      conditions: [{ type: "artifact_exists", target: "spec", met: false }],
    });
    expect(g.status).toBe("pending");

    const updated = repo.updateStatus(g.id, "passed");
    expect(updated.status).toBe("passed");
  });

  it("finds gates by workflow", () => {
    repo.create({ workflowId, name: "G1", type: "auto", fromPhase: "a", toPhase: "b", conditions: [] });
    repo.create({ workflowId, name: "G2", type: "human", fromPhase: "b", toPhase: "c", conditions: [] });
    expect(repo.findByWorkflow(workflowId)).toHaveLength(2);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/gate.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 Gate Repository**

Create: `src/lib/db/repositories/gate.ts`

```typescript
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { gates } from "../schema";

interface CreateGateInput {
  workflowId: string;
  name: string;
  type: "auto" | "human" | "hybrid";
  fromPhase: string;
  toPhase: string;
  conditions: unknown[];
}

export class GateRepository {
  constructor(private db: DB) {}

  create(input: CreateGateInput) {
    const id = uuid();
    this.db.insert(gates).values({
      id,
      workflowId: input.workflowId,
      name: input.name,
      type: input.type,
      fromPhase: input.fromPhase,
      toPhase: input.toPhase,
      conditions: input.conditions,
      status: "pending",
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(gates).where(eq(gates.id, id)).get();
  }

  findByWorkflow(workflowId: string) {
    return this.db.select().from(gates).where(eq(gates.workflowId, workflowId)).all();
  }

  updateStatus(id: string, status: "pending" | "passed" | "failed" | "waiting_human") {
    this.db.update(gates).set({ status }).where(eq(gates.id, id)).run();
    return this.findById(id)!;
  }

  updateConditions(id: string, conditions: unknown[]) {
    this.db.update(gates).set({ conditions }).where(eq(gates.id, id)).run();
    return this.findById(id)!;
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/gate.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Gate repository"
```

---

### Task 10: WorkflowRun + Event Repository

**Files:**
- Create: `src/lib/db/repositories/workflow-run.ts`
- Create: `src/lib/db/repositories/event.ts`
- Create: `tests/lib/db/repositories/workflow-run.test.ts`
- Create: `tests/lib/db/repositories/event.test.ts`

- [ ] **Step 1: 写 WorkflowRun + Event 测试**

Create: `tests/lib/db/repositories/workflow-run.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { EventRepository } from "@/lib/db/repositories/event";
import { DB } from "@/lib/db";

describe("WorkflowRunRepository", () => {
  let db: DB;
  let runRepo: WorkflowRunRepository;
  let eventRepo: EventRepository;
  let projectId: string;
  let workflowId: string;

  beforeEach(() => {
    db = createTestDb();
    const pRepo = new ProjectRepository(db);
    const wRepo = new WorkflowRepository(db);
    const p = pRepo.create({ name: "P", description: "" });
    const w = wRepo.create({ projectId: p.id });
    projectId = p.id;
    workflowId = w.id;
    runRepo = new WorkflowRunRepository(db);
    eventRepo = new EventRepository(db);
  });

  it("creates a run and appends events", () => {
    const run = runRepo.create({ projectId, workflowId });
    expect(run.status).toBe("running");

    eventRepo.append({
      workflowId,
      runId: run.id,
      type: "phase_started",
      payload: { phase: "brainstorming" },
    });

    const events = eventRepo.findByRun(run.id);
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("phase_started");
  });

  it("lists runs by project", () => {
    runRepo.create({ projectId, workflowId });
    runRepo.create({ projectId, workflowId });
    expect(runRepo.findByProject(projectId)).toHaveLength(2);
  });

  it("completes a run", () => {
    const run = runRepo.create({ projectId, workflowId });
    const completed = runRepo.complete(run.id, "completed");
    expect(completed.status).toBe("completed");
    expect(completed.completedAt).toBeDefined();
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/workflow-run.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 WorkflowRun Repository**

Create: `src/lib/db/repositories/workflow-run.ts`

```typescript
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { workflowRuns } from "../schema";

interface CreateRunInput {
  projectId: string;
  workflowId: string;
}

export class WorkflowRunRepository {
  constructor(private db: DB) {}

  create(input: CreateRunInput) {
    const id = uuid();
    this.db.insert(workflowRuns).values({
      id,
      projectId: input.projectId,
      workflowId: input.workflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(workflowRuns).where(eq(workflowRuns.id, id)).get();
  }

  findByProject(projectId: string) {
    return this.db.select().from(workflowRuns).where(eq(workflowRuns.projectId, projectId)).all();
  }

  complete(id: string, status: "completed" | "failed") {
    this.db.update(workflowRuns)
      .set({ status, completedAt: new Date().toISOString() })
      .where(eq(workflowRuns.id, id)).run();
    return this.findById(id)!;
  }

  updateStatus(id: string, status: "running" | "paused" | "completed" | "failed") {
    this.db.update(workflowRuns).set({ status }).where(eq(workflowRuns.id, id)).run();
    return this.findById(id)!;
  }
}
```

- [ ] **Step 4: 实现 Event Repository**

Create: `src/lib/db/repositories/event.ts`

```typescript
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { workflowEvents } from "../schema";

interface AppendEventInput {
  workflowId: string;
  runId: string;
  type: string;
  payload: Record<string, unknown>;
}

export class EventRepository {
  constructor(private db: DB) {}

  append(input: AppendEventInput) {
    const id = uuid();
    this.db.insert(workflowEvents).values({
      id,
      workflowId: input.workflowId,
      runId: input.runId,
      type: input.type,
      payload: input.payload,
      timestamp: new Date().toISOString(),
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(workflowEvents).where(eq(workflowEvents.id, id)).get();
  }

  findByRun(runId: string) {
    return this.db.select().from(workflowEvents).where(eq(workflowEvents.runId, runId)).all();
  }

  findByWorkflow(workflowId: string) {
    return this.db.select().from(workflowEvents).where(eq(workflowEvents.workflowId, workflowId)).all();
  }
}
```

- [ ] **Step 5: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/workflow-run.test.ts`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: add WorkflowRun and Event repositories with event-sourcing"
```

---

### Task 11: Message Repository

**Files:**
- Create: `src/lib/db/repositories/message.ts`
- Create: `tests/lib/db/repositories/message.test.ts`

- [ ] **Step 1: 写 Message 测试**

Create: `tests/lib/db/repositories/message.test.ts`

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { AgentRepository } from "@/lib/db/repositories/agent";
import { MessageRepository } from "@/lib/db/repositories/message";
import { DB } from "@/lib/db";

describe("MessageRepository", () => {
  let db: DB;
  let repo: MessageRepository;
  let agentId: string;
  let runId: string;

  beforeEach(() => {
    db = createTestDb();
    const pRepo = new ProjectRepository(db);
    const wRepo = new WorkflowRepository(db);
    const rRepo = new WorkflowRunRepository(db);
    const aRepo = new AgentRepository(db);
    const p = pRepo.create({ name: "P", description: "" });
    const w = wRepo.create({ projectId: p.id });
    const r = rRepo.create({ projectId: p.id, workflowId: w.id });
    const a = aRepo.create({ name: "A", role: "", systemPrompt: "", llmConfig: {} });
    agentId = a.id;
    runId = r.id;
    repo = new MessageRepository(db);
  });

  it("appends and retrieves messages", () => {
    repo.append({ agentId, runId, role: "user", content: "Hello", tokenCount: 5 });
    repo.append({ agentId, runId, role: "assistant", content: "Hi", tokenCount: 3 });
    const msgs = repo.findByAgentAndRun(agentId, runId);
    expect(msgs).toHaveLength(2);
    expect(msgs[0].role).toBe("user");
  });

  it("counts total tokens", () => {
    repo.append({ agentId, runId, role: "user", content: "A", tokenCount: 100 });
    repo.append({ agentId, runId, role: "assistant", content: "B", tokenCount: 200 });
    expect(repo.totalTokens(agentId, runId)).toBe(300);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

Run: `npx vitest run tests/lib/db/repositories/message.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 Message Repository**

Create: `src/lib/db/repositories/message.ts`

```typescript
import { eq, and, sql } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { messages } from "../schema";

interface AppendMessageInput {
  agentId: string;
  runId: string;
  role: "system" | "assistant" | "user" | "tool";
  content: string;
  toolCalls?: unknown[];
  tokenCount: number;
}

export class MessageRepository {
  constructor(private db: DB) {}

  append(input: AppendMessageInput) {
    const id = uuid();
    this.db.insert(messages).values({
      id,
      agentId: input.agentId,
      runId: input.runId,
      role: input.role,
      content: input.content,
      toolCalls: input.toolCalls || null,
      tokenCount: input.tokenCount,
      createdAt: new Date().toISOString(),
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(messages).where(eq(messages.id, id)).get();
  }

  findByAgentAndRun(agentId: string, runId: string) {
    return this.db.select().from(messages)
      .where(and(eq(messages.agentId, agentId), eq(messages.runId, runId)))
      .all();
  }

  totalTokens(agentId: string, runId: string) {
    const result = this.db.select({ total: sql<number>`sum(${messages.tokenCount})` })
      .from(messages)
      .where(and(eq(messages.agentId, agentId), eq(messages.runId, runId)))
      .get();
    return result?.total || 0;
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

Run: `npx vitest run tests/lib/db/repositories/message.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Message repository with token counting"
```

---

### Task 12: Docker Compose + Dockerfile

**Files:**
- Create: `docker-compose.yml`
- Create: `Dockerfile`
- Create: `sandbox/Dockerfile`

- [ ] **Step 1: 创建 Dockerfile**

Create: `Dockerfile`

```dockerfile
FROM node:20-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx drizzle-kit generate
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/drizzle ./drizzle
EXPOSE 3000
CMD ["node", "server.js"]
```

- [ ] **Step 2: 创建沙箱 Dockerfile**

Create: `sandbox/Dockerfile`

```dockerfile
FROM node:20-slim
RUN apt-get update && apt-get install -y git python3 && rm -rf /var/lib/apt/lists/*
RUN useradd -m -s /bin/bash sandbox
USER sandbox
WORKDIR /home/sandbox/workspace
```

- [ ] **Step 3: 创建 docker-compose.yml**

Create: `docker-compose.yml`

```yaml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data
    environment:
      - DATABASE_URL=./data/ai-teams.db
      - DOCKER_HOST=tcp://docker-proxy:2375
    depends_on:
      - docker-proxy

  docker-proxy:
    image: tecnativa/docker-socket-proxy
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    environment:
      - CONTAINERS=1
      - POST=1
      - IMAGES=1
```

- [ ] **Step 4: 更新 next.config.ts 启用 standalone**

Add `output: "standalone"` to `next.config.ts`.

- [ ] **Step 5: 验证 Docker 构建**

Run: `docker build -t ai-teams .`
Expected: 构建成功

- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: add Docker setup with socket proxy for sandbox isolation"
```

---

### Task 13: 全量测试验证

- [ ] **Step 1: 运行所有测试**

Run: `npx vitest run`
Expected: 所有测试通过

- [ ] **Step 2: 运行构建**

Run: `npm run build`
Expected: 构建成功

- [ ] **Step 3: 提交最终状态**

```bash
git add -A && git commit -m "chore: phase 1 complete — scaffold + data layer"
```
