# AI Teams Phase 3: Agent Runtime + Sandbox 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** 实现 Agent 子进程运行时和 Docker 沙箱管理器，Agent 通过 IPC 与主进程通信，代码在 Docker 容器中隔离执行。

**Architecture:** Agent Worker 运行在 child_process.fork 子进程中，通过 IPC 消息与 Orchestrator 通信。Sandbox Manager 通过 dockerode 管理容器生命周期。

**Tech Stack:** TypeScript, child_process, dockerode

---

## 文件结构

```
src/lib/agents/
├── runtime.ts          # Agent 子进程管理器
├── worker.ts           # Agent Worker 入口（子进程中运行）
├── types.ts            # Agent IPC 消息类型
└── tools/
    ├── index.ts         # 工具注册表
    ├── file-read.ts     # 文件读取工具
    ├── file-write.ts    # 文件写入工具
    └── shell.ts         # Shell 执行工具
src/lib/sandbox/
└── manager.ts          # Docker 容器生命周期管理
tests/lib/agents/
├── runtime.test.ts
└── types.test.ts
tests/lib/sandbox/
└── manager.test.ts
```

---

### Task 1: Agent IPC 类型 + Runtime 管理器

**Files:**
- Create: `src/lib/agents/types.ts`
- Create: `src/lib/agents/runtime.ts`
- Create: `src/lib/agents/worker.ts`
- Create: `tests/lib/agents/runtime.test.ts`

- [ ] **Step 1: 安装依赖**

```bash
npm install dockerode && npm install -D @types/dockerode
```

- [ ] **Step 2: 写测试**

Create: `tests/lib/agents/runtime.test.ts`

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { AgentIPCMessage, AgentStatus } from "@/lib/agents/types";

describe("Agent IPC Types", () => {
  it("defines valid message types", () => {
    const msg: AgentIPCMessage = {
      type: "task_assign",
      payload: { taskId: "t1", description: "do something" },
    };
    expect(msg.type).toBe("task_assign");
  });

  it("defines valid status values", () => {
    const statuses: AgentStatus[] = ["idle", "running", "waiting", "error"];
    expect(statuses).toHaveLength(4);
  });
});
```

- [ ] **Step 3: 运行测试验证失败**
- [ ] **Step 4: 实现类型**

Create: `src/lib/agents/types.ts`

```typescript
export type AgentStatus = "idle" | "running" | "waiting" | "error";

export type AgentIPCMessageType =
  | "task_assign"
  | "task_progress"
  | "task_complete"
  | "task_error"
  | "tool_request"
  | "tool_response"
  | "llm_request"
  | "llm_response"
  | "status_update"
  | "shutdown";

export interface AgentIPCMessage {
  type: AgentIPCMessageType;
  payload: Record<string, unknown>;
  timestamp?: string;
}

export interface AgentConfig {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  tools: string[];
  llmConfig: {
    provider: string;
    model: string;
    temperature: number;
    maxTokens: number;
  };
}
```

- [ ] **Step 5: 实现 Runtime 管理器**

Create: `src/lib/agents/runtime.ts`

```typescript
import { fork, ChildProcess } from "child_process";
import path from "path";
import { EventEmitter } from "events";
import { AgentIPCMessage, AgentConfig } from "./types";

interface ManagedAgent {
  config: AgentConfig;
  process: ChildProcess | null;
  status: "idle" | "running" | "waiting" | "error";
}

export class AgentRuntime extends EventEmitter {
  private agents = new Map<string, ManagedAgent>();

  spawn(config: AgentConfig): string {
    const workerPath = path.join(__dirname, "worker.js");
    const child = fork(workerPath, [], {
      stdio: ["pipe", "pipe", "pipe", "ipc"],
      env: { ...process.env, AGENT_CONFIG: JSON.stringify(config) },
    });

    const managed: ManagedAgent = {
      config,
      process: child,
      status: "idle",
    };

    child.on("message", (msg: AgentIPCMessage) => {
      this.emit("message", config.id, msg);
      if (msg.type === "status_update") {
        managed.status = (msg.payload.status as any) || "idle";
        this.emit("status", config.id, managed.status);
      }
    });

    child.on("exit", (code) => {
      managed.status = "error";
      managed.process = null;
      this.emit("exit", config.id, code);
    });

    this.agents.set(config.id, managed);
    return config.id;
  }

  send(agentId: string, message: AgentIPCMessage): boolean {
    const agent = this.agents.get(agentId);
    if (!agent?.process?.connected) return false;
    agent.process.send(message);
    return true;
  }

  kill(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    if (!agent?.process) return false;
    agent.process.kill();
    agent.process = null;
    agent.status = "idle";
    return true;
  }

  getStatus(agentId: string): string | undefined {
    return this.agents.get(agentId)?.status;
  }

  getAll(): Array<{ id: string; status: string }> {
    return Array.from(this.agents.entries()).map(([id, a]) => ({
      id,
      status: a.status,
    }));
  }
}
```

- [ ] **Step 6: 实现 Worker 骨架**

Create: `src/lib/agents/worker.ts`

```typescript
import { AgentIPCMessage, AgentConfig } from "./types";

const config: AgentConfig = JSON.parse(process.env.AGENT_CONFIG || "{}");

function sendMessage(msg: AgentIPCMessage) {
  if (process.send) {
    process.send({ ...msg, timestamp: new Date().toISOString() });
  }
}

process.on("message", async (msg: AgentIPCMessage) => {
  switch (msg.type) {
    case "task_assign":
      sendMessage({ type: "status_update", payload: { status: "running" } });
      // Task execution will be implemented in Phase 4 (Orchestrator)
      sendMessage({
        type: "task_complete",
        payload: { taskId: msg.payload.taskId, result: "placeholder" },
      });
      sendMessage({ type: "status_update", payload: { status: "idle" } });
      break;

    case "shutdown":
      sendMessage({ type: "status_update", payload: { status: "idle" } });
      process.exit(0);
      break;
  }
});

sendMessage({ type: "status_update", payload: { status: "idle" } });
```

- [ ] **Step 7: 运行测试验证通过**
- [ ] **Step 8: 提交**

```bash
git add -A && git commit -m "feat: add Agent IPC types, Runtime manager, and Worker skeleton"
```

---

### Task 2: Agent 工具系统

**Files:**
- Create: `src/lib/agents/tools/index.ts`
- Create: `src/lib/agents/tools/file-read.ts`
- Create: `src/lib/agents/tools/file-write.ts`
- Create: `src/lib/agents/tools/shell.ts`
- Create: `tests/lib/agents/tools.test.ts`

- [ ] **Step 1: 写测试**

Create: `tests/lib/agents/tools.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { ToolRegistry } from "@/lib/agents/tools";
import { FileReadTool } from "@/lib/agents/tools/file-read";
import { FileWriteTool } from "@/lib/agents/tools/file-write";
import { ShellTool } from "@/lib/agents/tools/shell";

describe("ToolRegistry", () => {
  it("registers and retrieves tools", () => {
    const registry = new ToolRegistry();
    registry.register(new FileReadTool());
    expect(registry.get("file_read")).toBeDefined();
    expect(registry.get("nonexistent")).toBeUndefined();
  });

  it("lists all registered tools", () => {
    const registry = new ToolRegistry();
    registry.register(new FileReadTool());
    registry.register(new FileWriteTool());
    registry.register(new ShellTool());
    expect(registry.listAll()).toHaveLength(3);
  });
});

describe("FileReadTool", () => {
  it("has correct definition", () => {
    const tool = new FileReadTool();
    expect(tool.name).toBe("file_read");
    expect(tool.definition.description).toBeDefined();
  });
});

describe("ShellTool", () => {
  it("has correct definition", () => {
    const tool = new ShellTool();
    expect(tool.name).toBe("shell");
  });
});
```

- [ ] **Step 2: 运行测试验证失败**
- [ ] **Step 3: 实现工具注册表**

Create: `src/lib/agents/tools/index.ts`

```typescript
import { ToolDefinition } from "@/lib/llm/types";

export interface AgentTool {
  name: string;
  definition: ToolDefinition;
  execute(args: Record<string, unknown>, workDir: string): Promise<string>;
}

export class ToolRegistry {
  private tools = new Map<string, AgentTool>();

  register(tool: AgentTool) {
    this.tools.set(tool.name, tool);
  }

  get(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  listAll(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  getDefinitions(): ToolDefinition[] {
    return this.listAll().map(t => t.definition);
  }
}
```

- [ ] **Step 4: 实现工具**

Create: `src/lib/agents/tools/file-read.ts`

```typescript
import { readFile } from "fs/promises";
import path from "path";
import { AgentTool } from "./index";

export class FileReadTool implements AgentTool {
  name = "file_read";
  definition = {
    name: "file_read",
    description: "Read the contents of a file",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "File path relative to workspace" } },
      required: ["path"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const filePath = path.resolve(workDir, args.path as string);
    return readFile(filePath, "utf-8");
  }
}
```

Create: `src/lib/agents/tools/file-write.ts`

```typescript
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { AgentTool } from "./index";

export class FileWriteTool implements AgentTool {
  name = "file_write";
  definition = {
    name: "file_write",
    description: "Write content to a file",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "File path relative to workspace" },
        content: { type: "string", description: "Content to write" },
      },
      required: ["path", "content"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const filePath = path.resolve(workDir, args.path as string);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, args.content as string, "utf-8");
    return `Written to ${args.path}`;
  }
}
```

Create: `src/lib/agents/tools/shell.ts`

```typescript
import { exec } from "child_process";
import { promisify } from "util";
import { AgentTool } from "./index";

const execAsync = promisify(exec);

export class ShellTool implements AgentTool {
  name = "shell";
  definition = {
    name: "shell",
    description: "Execute a shell command in the workspace",
    parameters: {
      type: "object",
      properties: { command: { type: "string", description: "Shell command to execute" } },
      required: ["command"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const { stdout, stderr } = await execAsync(args.command as string, {
      cwd: workDir,
      timeout: 30000,
    });
    return stdout + (stderr ? `\nSTDERR: ${stderr}` : "");
  }
}
```

- [ ] **Step 5: 运行测试验证通过**
- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: add Agent tool system with file and shell tools"
```

---

### Task 3: Docker Sandbox Manager

**Files:**
- Create: `src/lib/sandbox/manager.ts`
- Create: `tests/lib/sandbox/manager.test.ts`

- [ ] **Step 1: 写测试**

Create: `tests/lib/sandbox/manager.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { SandboxManager, SandboxConfig } from "@/lib/sandbox/manager";

describe("SandboxManager", () => {
  it("creates a manager instance", () => {
    const manager = new SandboxManager();
    expect(manager).toBeDefined();
  });

  it("generates container config from sandbox config", () => {
    const manager = new SandboxManager();
    const config: SandboxConfig = {
      projectId: "p1",
      image: "ai-teams-sandbox:latest",
      memoryLimit: "512m",
      cpuLimit: 1,
      networkDisabled: true,
      timeout: 300000,
    };
    const containerConfig = manager.buildContainerConfig(config);
    expect(containerConfig.Image).toBe("ai-teams-sandbox:latest");
    expect(containerConfig.HostConfig.Memory).toBe(536870912);
    expect(containerConfig.HostConfig.NetworkMode).toBe("none");
  });
});
```

- [ ] **Step 2: 运行测试验证失败**
- [ ] **Step 3: 实现**

Create: `src/lib/sandbox/manager.ts`

```typescript
import Docker from "dockerode";

export interface SandboxConfig {
  projectId: string;
  image: string;
  memoryLimit?: string;
  cpuLimit?: number;
  networkDisabled?: boolean;
  timeout?: number;
}

interface ContainerConfig {
  Image: string;
  Cmd: string[];
  HostConfig: {
    Memory: number;
    NanoCpus: number;
    NetworkMode: string;
    SecurityOpt: string[];
    Binds: string[];
  };
  WorkingDir: string;
  User: string;
}

function parseMemory(mem: string): number {
  const units: Record<string, number> = { k: 1024, m: 1024 ** 2, g: 1024 ** 3 };
  const match = mem.match(/^(\d+)([kmg])$/i);
  if (!match) return 512 * 1024 * 1024;
  return parseInt(match[1]) * (units[match[2].toLowerCase()] || 1);
}

export class SandboxManager {
  private docker: Docker;
  private containers = new Map<string, Docker.Container>();

  constructor(dockerHost?: string) {
    this.docker = dockerHost
      ? new Docker({ host: dockerHost, port: 2375 })
      : new Docker();
  }

  buildContainerConfig(config: SandboxConfig): ContainerConfig {
    return {
      Image: config.image,
      Cmd: ["sleep", "infinity"],
      HostConfig: {
        Memory: parseMemory(config.memoryLimit || "512m"),
        NanoCpus: (config.cpuLimit || 1) * 1e9,
        NetworkMode: config.networkDisabled ? "none" : "bridge",
        SecurityOpt: ["no-new-privileges"],
        Binds: [],
      },
      WorkingDir: "/home/sandbox/workspace",
      User: "sandbox",
    };
  }

  async create(config: SandboxConfig): Promise<string> {
    const containerConfig = this.buildContainerConfig(config);
    const container = await this.docker.createContainer(containerConfig as any);
    await container.start();
    this.containers.set(config.projectId, container);
    return container.id;
  }

  async exec(projectId: string, command: string[]): Promise<{ stdout: string; exitCode: number }> {
    const container = this.containers.get(projectId);
    if (!container) throw new Error(`No sandbox for project ${projectId}`);

    const exec = await container.exec({
      Cmd: command,
      AttachStdout: true,
      AttachStderr: true,
      WorkingDir: "/home/sandbox/workspace",
    });

    const stream = await exec.start({ Detach: false, Tty: false });
    const output = await new Promise<string>((resolve) => {
      let data = "";
      stream.on("data", (chunk: Buffer) => { data += chunk.toString(); });
      stream.on("end", () => resolve(data));
    });

    const inspect = await exec.inspect();
    return { stdout: output, exitCode: inspect.ExitCode || 0 };
  }

  async destroy(projectId: string): Promise<void> {
    const container = this.containers.get(projectId);
    if (!container) return;
    try {
      await container.stop({ t: 5 });
    } catch {}
    await container.remove({ force: true });
    this.containers.delete(projectId);
  }

  async destroyAll(): Promise<void> {
    for (const projectId of this.containers.keys()) {
      await this.destroy(projectId);
    }
  }
}
```

- [ ] **Step 4: 运行测试验证通过**
- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add Docker Sandbox Manager"
```

---

### Task 4: 全量验证

- [ ] **Step 1: 运行所有测试**

Run: `npx vitest run`
Expected: 所有测试通过

- [ ] **Step 2: 运行构建**

Run: `npm run build`
Expected: 构建成功

- [ ] **Step 3: 提交**

```bash
git add -A && git commit -m "chore: phase 3 complete — Agent Runtime + Sandbox"
```
