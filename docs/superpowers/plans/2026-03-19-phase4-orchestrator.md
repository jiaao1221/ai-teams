# AI Teams Phase 4: Orchestrator 工作流引擎

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** 实现工作流引擎核心——状态机、门禁逻辑、任务调度器，驱动四阶段流程运转。

**Architecture:** 状态机模式，Orchestrator 管理工作流生命周期，Scheduler 基于 DAG 调度任务，GateChecker 评估门禁条件。

**Tech Stack:** TypeScript, EventEmitter

---

## 文件结构

```
src/lib/orchestrator/
├── engine.ts           # 工作流状态机核心
├── scheduler.ts        # DAG 任务调度器
├── gates.ts            # 门禁评估逻辑
└── types.ts            # Orchestrator 类型
tests/lib/orchestrator/
├── engine.test.ts
├── scheduler.test.ts
└── gates.test.ts
```

---

### Task 1: Orchestrator 类型 + DAG 调度器

**Files:**
- Create: `src/lib/orchestrator/types.ts`
- Create: `src/lib/orchestrator/scheduler.ts`
- Create: `tests/lib/orchestrator/scheduler.test.ts`

- [ ] **Step 1: 写测试**

Create: `tests/lib/orchestrator/scheduler.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { TaskScheduler, SchedulableTask } from "@/lib/orchestrator/scheduler";

describe("TaskScheduler", () => {
  it("returns tasks with no dependencies as ready", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "pending" },
      { id: "t2", dependsOn: ["t1"], status: "pending" },
    ];
    const scheduler = new TaskScheduler(tasks);
    const ready = scheduler.getReady();
    expect(ready).toHaveLength(1);
    expect(ready[0].id).toBe("t1");
  });

  it("releases downstream tasks when dependency completes", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "completed" },
      { id: "t2", dependsOn: ["t1"], status: "pending" },
      { id: "t3", dependsOn: ["t1", "t2"], status: "pending" },
    ];
    const scheduler = new TaskScheduler(tasks);
    const ready = scheduler.getReady();
    expect(ready).toHaveLength(1);
    expect(ready[0].id).toBe("t2");
  });

  it("returns empty when all tasks completed", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "completed" },
    ];
    const scheduler = new TaskScheduler(tasks);
    expect(scheduler.getReady()).toHaveLength(0);
  });

  it("detects if all tasks are done", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "completed" },
      { id: "t2", dependsOn: ["t1"], status: "completed" },
    ];
    const scheduler = new TaskScheduler(tasks);
    expect(scheduler.isComplete()).toBe(true);
  });

  it("marks task status", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "pending" },
    ];
    const scheduler = new TaskScheduler(tasks);
    scheduler.markStatus("t1", "running");
    expect(scheduler.getReady()).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test, verify fail**
- [ ] **Step 3: Implement types**

Create: `src/lib/orchestrator/types.ts`

```typescript
export type WorkflowPhase = "brainstorming" | "planning" | "implementing" | "finishing";
export type WorkflowStatus = "idle" | "running" | "paused" | "completed" | "failed";
export type TaskStatus = "pending" | "running" | "reviewing" | "completed" | "failed";

export interface PhaseTransition {
  from: WorkflowPhase;
  to: WorkflowPhase;
  gateId: string;
}

export const PHASE_ORDER: WorkflowPhase[] = ["brainstorming", "planning", "implementing", "finishing"];

export const PHASE_TRANSITIONS: PhaseTransition[] = [
  { from: "brainstorming", to: "planning", gateId: "gate:brainstorm-to-plan" },
  { from: "planning", to: "implementing", gateId: "gate:plan-to-implement" },
  { from: "implementing", to: "finishing", gateId: "gate:implement-to-finish" },
];
```

- [ ] **Step 4: Implement scheduler**

Create: `src/lib/orchestrator/scheduler.ts`

```typescript
export interface SchedulableTask {
  id: string;
  dependsOn: string[];
  status: "pending" | "running" | "reviewing" | "completed" | "failed";
}

export class TaskScheduler {
  private tasks: Map<string, SchedulableTask>;

  constructor(tasks: SchedulableTask[]) {
    this.tasks = new Map(tasks.map(t => [t.id, { ...t }]));
  }

  getReady(): SchedulableTask[] {
    const completed = new Set(
      Array.from(this.tasks.values())
        .filter(t => t.status === "completed")
        .map(t => t.id)
    );
    return Array.from(this.tasks.values()).filter(t => {
      if (t.status !== "pending") return false;
      return t.dependsOn.every(d => completed.has(d));
    });
  }

  markStatus(taskId: string, status: SchedulableTask["status"]) {
    const task = this.tasks.get(taskId);
    if (task) task.status = status;
  }

  isComplete(): boolean {
    return Array.from(this.tasks.values()).every(
      t => t.status === "completed" || t.status === "failed"
    );
  }

  hasFailed(): boolean {
    return Array.from(this.tasks.values()).some(t => t.status === "failed");
  }
}
```

- [ ] **Step 5: Run test, verify pass**
- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: add Orchestrator types and DAG task scheduler"
```

---

### Task 2: 门禁评估逻辑

**Files:**
- Create: `src/lib/orchestrator/gates.ts`
- Create: `tests/lib/orchestrator/gates.test.ts`

- [ ] **Step 1: 写测试**

Create: `tests/lib/orchestrator/gates.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { GateChecker, GateCondition } from "@/lib/orchestrator/gates";

describe("GateChecker", () => {
  it("passes when all conditions met", () => {
    const conditions: GateCondition[] = [
      { type: "artifact_exists", target: "spec", met: true },
      { type: "review_passed", target: "spec-review", met: true },
    ];
    expect(GateChecker.evaluate(conditions)).toBe("passed");
  });

  it("fails when any condition not met", () => {
    const conditions: GateCondition[] = [
      { type: "artifact_exists", target: "spec", met: true },
      { type: "human_approved", target: "user", met: false },
    ];
    expect(GateChecker.evaluate(conditions)).toBe("waiting_human");
  });

  it("returns pending when no conditions", () => {
    expect(GateChecker.evaluate([])).toBe("pending");
  });

  it("identifies blocking condition type", () => {
    const conditions: GateCondition[] = [
      { type: "tests_passed", target: "all", met: false },
    ];
    expect(GateChecker.evaluate(conditions)).toBe("failed");
  });
});
```

- [ ] **Step 2: Run test, verify fail**
- [ ] **Step 3: Implement**

Create: `src/lib/orchestrator/gates.ts`

```typescript
export interface GateCondition {
  type: "artifact_exists" | "review_passed" | "tests_passed" | "human_approved";
  target: string;
  met: boolean;
}

export type GateStatus = "pending" | "passed" | "failed" | "waiting_human";

export class GateChecker {
  static evaluate(conditions: GateCondition[]): GateStatus {
    if (conditions.length === 0) return "pending";

    const allMet = conditions.every(c => c.met);
    if (allMet) return "passed";

    const unmet = conditions.filter(c => !c.met);
    const needsHuman = unmet.some(c => c.type === "human_approved");
    if (needsHuman) return "waiting_human";

    return "failed";
  }

  static getUnmetConditions(conditions: GateCondition[]): GateCondition[] {
    return conditions.filter(c => !c.met);
  }
}
```

- [ ] **Step 4: Run test, verify pass**
- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add Gate evaluation logic"
```

---

### Task 3: 工作流引擎核心

**Files:**
- Create: `src/lib/orchestrator/engine.ts`
- Create: `tests/lib/orchestrator/engine.test.ts`

- [ ] **Step 1: 写测试**

Create: `tests/lib/orchestrator/engine.test.ts`

```typescript
import { describe, it, expect } from "vitest";
import { WorkflowEngine } from "@/lib/orchestrator/engine";

describe("WorkflowEngine", () => {
  it("initializes with brainstorming phase", () => {
    const engine = new WorkflowEngine("wf1");
    expect(engine.getCurrentPhase()).toBe("brainstorming");
    expect(engine.getStatus()).toBe("idle");
  });

  it("starts and transitions to running", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    expect(engine.getStatus()).toBe("running");
  });

  it("advances phase when gate passes", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    engine.passGate("brainstorming");
    expect(engine.getCurrentPhase()).toBe("planning");
  });

  it("pauses and resumes", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    engine.pause();
    expect(engine.getStatus()).toBe("paused");
    engine.resume();
    expect(engine.getStatus()).toBe("running");
  });

  it("completes after finishing phase", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    engine.passGate("brainstorming");
    engine.passGate("planning");
    engine.passGate("implementing");
    engine.complete();
    expect(engine.getStatus()).toBe("completed");
  });

  it("emits phase change events", () => {
    const engine = new WorkflowEngine("wf1");
    const events: string[] = [];
    engine.on("phase_changed", (phase) => events.push(phase));
    engine.start();
    engine.passGate("brainstorming");
    expect(events).toContain("planning");
  });
});
```

- [ ] **Step 2: Run test, verify fail**
- [ ] **Step 3: Implement**

Create: `src/lib/orchestrator/engine.ts`

```typescript
import { EventEmitter } from "events";
import { WorkflowPhase, WorkflowStatus, PHASE_ORDER } from "./types";

export class WorkflowEngine extends EventEmitter {
  private phase: WorkflowPhase = "brainstorming";
  private status: WorkflowStatus = "idle";

  constructor(private workflowId: string) {
    super();
  }

  getWorkflowId(): string {
    return this.workflowId;
  }

  getCurrentPhase(): WorkflowPhase {
    return this.phase;
  }

  getStatus(): WorkflowStatus {
    return this.status;
  }

  start() {
    this.status = "running";
    this.emit("status_changed", this.status);
    this.emit("phase_changed", this.phase);
  }

  pause() {
    if (this.status === "running") {
      this.status = "paused";
      this.emit("status_changed", this.status);
    }
  }

  resume() {
    if (this.status === "paused") {
      this.status = "running";
      this.emit("status_changed", this.status);
    }
  }

  passGate(fromPhase: WorkflowPhase) {
    if (this.phase !== fromPhase) return;
    const idx = PHASE_ORDER.indexOf(fromPhase);
    if (idx < PHASE_ORDER.length - 1) {
      this.phase = PHASE_ORDER[idx + 1];
      this.emit("gate_passed", fromPhase, this.phase);
      this.emit("phase_changed", this.phase);
    }
  }

  complete() {
    this.status = "completed";
    this.emit("status_changed", this.status);
    this.emit("completed");
  }

  fail(reason: string) {
    this.status = "failed";
    this.emit("status_changed", this.status);
    this.emit("failed", reason);
  }
}
```

- [ ] **Step 4: Run test, verify pass**
- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add Workflow Engine state machine"
```

---

### Task 4: 全量验证

- [ ] **Step 1: Run all tests**: `npx vitest run`
- [ ] **Step 2: Run build**: `npm run build`
- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "chore: phase 4 complete — Orchestrator"
```
