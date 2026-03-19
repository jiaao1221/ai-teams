# AI Teams Phase 5: WebSocket + API Layer

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** 实现 REST API 端点和 WebSocket 实时推送，连接前后端。

**Architecture:** Next.js API Routes 做 REST，socket.io 做 WebSocket 实时推送。

**Tech Stack:** Next.js API Routes, socket.io

---

## 文件结构

```
src/app/api/
├── projects/
│   └── route.ts            # GET (list), POST (create)
├── projects/[id]/
│   └── route.ts            # GET, PUT, DELETE
├── workflows/[id]/
│   ├── route.ts            # GET workflow with graph
│   └── run/route.ts        # POST start run
├── agents/
│   └── route.ts            # GET (list), POST (create)
└── ws/
    └── route.ts            # WebSocket upgrade endpoint
src/lib/ws/
├── server.ts               # socket.io server setup
└── events.ts               # event type definitions
tests/lib/ws/
└── events.test.ts
```

---

### Task 1: WebSocket 事件类型 + 服务器

**Files:**
- Create: `src/lib/ws/events.ts`
- Create: `src/lib/ws/server.ts`
- Create: `tests/lib/ws/events.test.ts`

- [ ] **Step 1: 安装依赖**

```bash
npm install socket.io socket.io-client && npm install -D @types/node
```

- [ ] **Step 2: 写测试**

Create: `tests/lib/ws/events.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { WSEventType, createWSEvent } from "@/lib/ws/events";

describe("WebSocket Events", () => {
  it("defines all event types", () => {
    const types: WSEventType[] = [
      "workflow:status", "phase:changed", "task:status",
      "agent:status", "gate:status", "agent:message",
    ];
    expect(types).toHaveLength(6);
  });

  it("creates a typed event", () => {
    const event = createWSEvent("task:status", { taskId: "t1", status: "running" });
    expect(event.type).toBe("task:status");
    expect(event.payload.taskId).toBe("t1");
    expect(event.timestamp).toBeDefined();
  });
});
```

- [ ] **Step 3: Implement events**

Create: `src/lib/ws/events.ts`

```typescript
export type WSEventType =
  | "workflow:status"
  | "phase:changed"
  | "task:status"
  | "agent:status"
  | "gate:status"
  | "agent:message";

export interface WSEvent {
  type: WSEventType;
  payload: Record<string, unknown>;
  timestamp: string;
}

export function createWSEvent(type: WSEventType, payload: Record<string, unknown>): WSEvent {
  return { type, payload, timestamp: new Date().toISOString() };
}
```

- [ ] **Step 4: Implement server**

Create: `src/lib/ws/server.ts`

```typescript
import { Server as HTTPServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { WSEvent } from "./events";

let io: SocketIOServer | null = null;

export function initWebSocket(httpServer: HTTPServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: { origin: "*", methods: ["GET", "POST"] },
    path: "/api/ws",
  });

  io.on("connection", (socket) => {
    socket.on("join:project", (projectId: string) => {
      socket.join(`project:${projectId}`);
    });

    socket.on("leave:project", (projectId: string) => {
      socket.leave(`project:${projectId}`);
    });
  });

  return io;
}

export function broadcast(projectId: string, event: WSEvent) {
  if (io) {
    io.to(`project:${projectId}`).emit(event.type, event);
  }
}

export function getIO(): SocketIOServer | null {
  return io;
}
```

- [ ] **Step 5: Run test, verify pass**
- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: add WebSocket event types and server"
```

---

### Task 2: Project API Routes

**Files:**
- Create: `src/app/api/projects/route.ts`
- Create: `src/app/api/projects/[id]/route.ts`

- [ ] **Step 1: Implement list + create**

Create: `src/app/api/projects/route.ts`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProjectRepository } from "@/lib/db/repositories/project";

function getRepo() {
  return new ProjectRepository(getDb());
}

export async function GET() {
  const projects = getRepo().findAll();
  return NextResponse.json(projects);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  if (!body.name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }
  const project = getRepo().create({
    name: body.name,
    description: body.description || "",
  });
  return NextResponse.json(project, { status: 201 });
}
```

- [ ] **Step 2: Implement get + update + delete**

Create: `src/app/api/projects/[id]/route.ts`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProjectRepository } from "@/lib/db/repositories/project";

function getRepo() {
  return new ProjectRepository(getDb());
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = getRepo().findById(id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(project);
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json();
  const project = getRepo().update(id, body);
  return NextResponse.json(project);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  getRepo().delete(id);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "feat: add Project REST API routes"
```

---

### Task 3: Workflow + Agent API Routes

**Files:**
- Create: `src/app/api/workflows/[id]/route.ts`
- Create: `src/app/api/workflows/[id]/run/route.ts`
- Create: `src/app/api/agents/route.ts`

- [ ] **Step 1: Implement workflow routes**

Create: `src/app/api/workflows/[id]/route.ts`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";

function getRepo() {
  return new WorkflowRepository(getDb());
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const wf = getRepo().findByIdWithGraph(id);
  if (!wf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(wf);
}
```

Create: `src/app/api/workflows/[id]/run/route.ts`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const wfRepo = new WorkflowRepository(db);
  const wf = wfRepo.findById(id);
  if (!wf) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  const runRepo = new WorkflowRunRepository(db);
  const run = runRepo.create({ projectId: wf.projectId, workflowId: id });
  return NextResponse.json(run, { status: 201 });
}
```

- [ ] **Step 2: Implement agent routes**

Create: `src/app/api/agents/route.ts`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { AgentRepository } from "@/lib/db/repositories/agent";

function getRepo() {
  return new AgentRepository(getDb());
}

export async function GET() {
  return NextResponse.json(getRepo().findAll());
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  if (!body.name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }
  const agent = getRepo().create({
    name: body.name,
    role: body.role || "",
    systemPrompt: body.systemPrompt || "",
    llmConfig: body.llmConfig || {},
    tools: body.tools,
  });
  return NextResponse.json(agent, { status: 201 });
}
```

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "feat: add Workflow and Agent REST API routes"
```

---

### Task 4: 全量验证

- [ ] **Step 1: Run all tests**: `npx vitest run`
- [ ] **Step 2: Run build**: `npm run build`
- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "chore: phase 5 complete — API Layer"
```
