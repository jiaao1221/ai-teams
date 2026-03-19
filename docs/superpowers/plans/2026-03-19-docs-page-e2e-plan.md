# 中文文档页面 + 工作流执行 + E2E 测试 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Chinese documentation page, complete the workflow execution pipeline, and verify everything end-to-end with Playwright.

**Architecture:** Three independent workstreams — (1) static docs page with FAQ accordion, (2) backend workflow runner that orchestrates Engine + Scheduler + AgentRuntime + LLM, (3) E2E tests covering the full user journey. The runner is the critical path; docs and tests depend on it for full-flow verification.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind 4, Playwright 1.58, Anthropic SDK, better-sqlite3/Drizzle ORM.

**Spec:** `docs/superpowers/specs/2026-03-19-docs-page-e2e-design.md`

---

## File Structure

| Action | File | Responsibility |
|--------|------|----------------|
| Create | `src/components/docs/faq-accordion.tsx` | Client component: FAQ fold/unfold interaction |
| Create | `src/app/docs/page.tsx` | Server component: Chinese docs page with 3 sections |
| Create | `src/lib/orchestrator/runner.ts` | WorkflowRunner: orchestrates Engine + Scheduler + Runtime + DB |
| Create | `src/app/api/projects/[id]/artifacts/route.ts` | GET endpoint: list artifacts by project |
| Modify | `src/components/common/header.tsx` | Add "使用文档" nav link |
| Modify | `src/lib/agents/worker.ts` | Integrate real LLM calls via AnthropicProvider |
| Modify | `src/app/api/workflows/[id]/run/route.ts` | Start WorkflowRunner async on POST |
| Modify | `src/app/project/[id]/page.tsx` | Add polling for project phase, workflow status, artifacts |
| Modify | `e2e/app.spec.ts` | Add docs page + full workflow E2E tests |

---

## Task 1: FAQ Accordion Client Component

**Files:**
- Create: `src/components/docs/faq-accordion.tsx`

- [ ] **Step 1: Create the FAQ accordion component**

```tsx
// src/components/docs/faq-accordion.tsx
"use client";
import { useState } from "react";

interface FaqItem {
  question: string;
  answer: string;
}

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="border border-slate-700 rounded-lg">
          <button
            onClick={() => setOpenIndex(openIndex === i ? null : i)}
            className="w-full text-left px-4 py-3 flex justify-between items-center hover:bg-slate-800 rounded-lg"
            aria-expanded={openIndex === i}
          >
            <span className="font-medium">{item.question}</span>
            <span className="text-slate-400 text-sm">{openIndex === i ? "▲" : "▼"}</span>
          </button>
          {openIndex === i && (
            <div className="px-4 pb-3 text-sm text-slate-400">{item.answer}</div>
          )}
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Verify no TypeScript errors**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors related to `faq-accordion.tsx`

- [ ] **Step 3: Commit**

```bash
git add src/components/docs/faq-accordion.tsx
git commit -m "feat: add FAQ accordion client component"
```

---

## Task 2: Chinese Documentation Page

**Files:**
- Create: `src/app/docs/page.tsx`
- Modify: `src/components/common/header.tsx`

- [ ] **Step 1: Add "使用文档" link to Header**

In `src/components/common/header.tsx`, add a `Link` import and a nav link:

```tsx
"use client";
import Link from "next/link";

export function Header() {
  return (
    <header className="h-12 bg-slate-950 border-b border-slate-800 flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        <Link href="/" className="text-blue-400 font-bold text-lg">AI Teams</Link>
      </div>
      <div className="flex gap-2">
        <Link href="/docs" className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded hover:text-blue-400">使用文档</Link>
        <button className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded">Settings</button>
        <button className="text-xs bg-slate-800 text-slate-400 px-3 py-1 rounded">API Keys</button>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: Create the docs page**

Create `src/app/docs/page.tsx` as a Server Component (no `"use client"`). Content includes:
- Title "使用文档" with anchor nav links
- Section 1 `#guide`: 端到端使用流程 (7 steps)
- Section 2 `#ui`: 界面功能介绍 (homepage, project detail, sidebar, canvas, agent panel)
- Section 3 `#faq`: 常见问题 (using FaqAccordion client component)

```tsx
import { FaqAccordion } from "@/components/docs/faq-accordion";

const faqItems = [
  { question: "如何配置 API 密钥？", answer: "点击页面右上角的「API Keys」按钮，在弹出的面板中输入对应服务商的 API 密钥。支持 Anthropic、OpenAI、Google 等多个服务商。" },
  { question: "支持哪些 AI 模型？", answer: "目前支持 Anthropic Claude 系列、OpenAI GPT 系列、Google Gemini 系列，以及通过 Ollama 运行的本地模型。" },
  { question: "工作流阶段之间的门禁是什么？", answer: "门禁（Gate）是阶段之间的质量检查点。每个门禁包含一组条件，只有所有条件满足后，工作流才会推进到下一阶段。门禁类型包括自动检查、人工审核和混合模式。" },
  { question: "如何查看 Agent 的执行日志？", answer: "在项目详情页的右侧栏中，切换到「Activity」标签页即可查看所有 Agent 的执行日志和状态变化记录。" },
];

export default function DocsPage() {
  return (
    <div className="flex-1 p-8 max-w-4xl mx-auto w-full">
      <h1 className="text-2xl font-bold mb-4">使用文档</h1>
      <nav className="flex gap-3 mb-8">
        <a href="#guide" className="text-sm text-blue-400 hover:underline">端到端使用流程</a>
        <a href="#ui" className="text-sm text-blue-400 hover:underline">界面功能介绍</a>
        <a href="#faq" className="text-sm text-blue-400 hover:underline">常见问题</a>
      </nav>

      {/* Section 1: 端到端使用流程 */}
      <section id="guide" className="mb-12">
        <h2 className="text-xl font-semibold mb-4 border-b border-slate-700 pb-2">端到端使用流程</h2>
        <div className="space-y-4">
          <div className="flex gap-3">
            <span className="text-blue-400 font-bold min-w-[2rem]">1.</span>
            <div><p className="font-medium">创建项目</p><p className="text-sm text-slate-400">在首页输入项目名称，点击「Create」按钮创建新项目。</p></div>
          </div>
          <div className="flex gap-3">
            <span className="text-blue-400 font-bold min-w-[2rem]">2.</span>
            <div><p className="font-medium">进入项目</p><p className="text-sm text-slate-400">点击项目卡片进入项目详情页，查看工作流全貌。</p></div>
          </div>
          <div className="flex gap-3">
            <span className="text-blue-400 font-bold min-w-[2rem]">3.</span>
            <div><p className="font-medium">了解工作流阶段</p><p className="text-sm text-slate-400">左侧栏展示四个阶段：头脑风暴 → 规划 → 实现 → 收尾。每个阶段由 AI Agent 协作完成。</p></div>
          </div>
          <div className="flex gap-3">
            <span className="text-blue-400 font-bold min-w-[2rem]">4.</span>
            <div><p className="font-medium">查看画布</p><p className="text-sm text-slate-400">中央区域的可视化画布展示阶段节点和质量门禁，直观呈现工作流结构。</p></div>
          </div>
          <div className="flex gap-3">
            <span className="text-blue-400 font-bold min-w-[2rem]">5.</span>
            <div><p className="font-medium">管理 Agent</p><p className="text-sm text-slate-400">右侧栏查看和配置 AI Agent，每个 Agent 负责特定阶段的任务。</p></div>
          </div>
          <div className="flex gap-3">
            <span className="text-blue-400 font-bold min-w-[2rem]">6.</span>
            <div><p className="font-medium">运行工作流</p><p className="text-sm text-slate-400">启动自动化流程，Agent 按阶段协作完成从需求分析到代码交付的全过程。</p></div>
          </div>
          <div className="flex gap-3">
            <span className="text-blue-400 font-bold min-w-[2rem]">7.</span>
            <div><p className="font-medium">查看产出物</p><p className="text-sm text-slate-400">在左侧栏「Artifacts」区域查看各阶段生成的文档、代码、测试报告等产出物。</p></div>
          </div>
        </div>
      </section>

      {/* Section 2: 界面功能介绍 */}
      <section id="ui" className="mb-12">
        <h2 className="text-xl font-semibold mb-4 border-b border-slate-700 pb-2">界面功能介绍</h2>
        <div className="space-y-6">
          <div>
            <h3 className="font-medium text-blue-400 mb-2">首页</h3>
            <p className="text-sm text-slate-400">展示所有项目列表。通过顶部输入框和「Create」按钮快速创建新项目。每个项目卡片显示名称、描述和当前阶段。</p>
          </div>
          <div>
            <h3 className="font-medium text-blue-400 mb-2">项目详情页</h3>
            <p className="text-sm text-slate-400 mb-2">采用三栏布局，提供项目的完整视图：</p>
            <ul className="text-sm text-slate-400 space-y-1 ml-4">
              <li>左侧栏：阶段（Phases）列表、门禁（Gates）状态、产出物（Artifacts）列表</li>
              <li>中央画布：React Flow 可视化工作流编辑器，支持 Canvas、Chat、Monitor 三个标签页</li>
              <li>右侧栏：Agent 列表和活动日志（Activity）</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Section 3: 常见问题 */}
      <section id="faq">
        <h2 className="text-xl font-semibold mb-4 border-b border-slate-700 pb-2">常见问题</h2>
        <FaqAccordion items={faqItems} />
      </section>
    </div>
  );
}
```

- [ ] **Step 3: Verify no TypeScript errors**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/app/docs/page.tsx src/components/common/header.tsx src/components/docs/faq-accordion.tsx
git commit -m "feat: add Chinese documentation page with FAQ accordion"
```

---

## Task 3: Worker LLM Integration

**Files:**
- Modify: `src/lib/agents/worker.ts`

- [ ] **Step 1: Replace placeholder with real LLM call**

Replace the entire content of `src/lib/agents/worker.ts`:

```typescript
import { AgentIPCMessage, AgentConfig } from "./types";
import { AnthropicProvider } from "../llm/anthropic";
import { ChatRequest } from "../llm/types";

const config: AgentConfig = JSON.parse(process.env.AGENT_CONFIG || "{}");

function sendMessage(msg: AgentIPCMessage) {
  if (process.send) {
    process.send({ ...msg, timestamp: new Date().toISOString() });
  }
}

async function handleTaskAssign(msg: AgentIPCMessage) {
  sendMessage({ type: "status_update", payload: { status: "running" } });

  try {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

    const provider = new AnthropicProvider(apiKey);
    const taskDescription = (msg.payload.description as string) || "Complete the assigned task.";
    const context = (msg.payload.context as string) || "";

    const request: ChatRequest = {
      messages: [
        ...(config.systemPrompt ? [{ role: "system" as const, content: config.systemPrompt }] : []),
        { role: "user" as const, content: context ? `Context from previous phase:\n${context}\n\nTask: ${taskDescription}` : taskDescription },
      ],
      model: config.llmConfig?.model || "claude-sonnet-4-6",
      temperature: config.llmConfig?.temperature ?? 0.7,
      maxTokens: config.llmConfig?.maxTokens || 4096,
    };

    const response = await provider.chat(request);

    sendMessage({
      type: "task_complete",
      payload: {
        taskId: msg.payload.taskId,
        result: response.content,
        tokenUsage: response.tokenUsage,
      },
    });
  } catch (err) {
    sendMessage({
      type: "task_error",
      payload: {
        taskId: msg.payload.taskId,
        error: err instanceof Error ? err.message : String(err),
      },
    });
  }

  sendMessage({ type: "status_update", payload: { status: "idle" } });
}

process.on("message", async (msg: AgentIPCMessage) => {
  switch (msg.type) {
    case "task_assign":
      await handleTaskAssign(msg);
      break;
    case "shutdown":
      sendMessage({ type: "status_update", payload: { status: "idle" } });
      process.exit(0);
      break;
  }
});

sendMessage({ type: "status_update", payload: { status: "idle" } });
```

- [ ] **Step 2: Verify no TypeScript errors**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors related to `worker.ts`

- [ ] **Step 3: Commit**

```bash
git add src/lib/agents/worker.ts
git commit -m "feat: integrate real LLM calls in agent worker"
```

---

## Task 4: WorkflowRunner

**Files:**
- Create: `src/lib/orchestrator/runner.ts`

- [ ] **Step 1: Create the WorkflowRunner**

```typescript
// src/lib/orchestrator/runner.ts
import { DB } from "../db/index";
import { WorkflowEngine } from "./engine";
import { TaskScheduler, SchedulableTask } from "./scheduler";
import { GateChecker, GateCondition } from "./gates";
import { PHASE_ORDER, WorkflowPhase } from "./types";
import { AgentRuntime } from "../agents/runtime";
import { AgentIPCMessage } from "../agents/types";
import { TaskRepository } from "../db/repositories/task";
import { ArtifactRepository } from "../db/repositories/artifact";
import { GateRepository } from "../db/repositories/gate";
import { ProjectRepository } from "../db/repositories/project";
import { WorkflowRunRepository } from "../db/repositories/workflow-run";
import { WorkflowRepository } from "../db/repositories/workflow";
import { AgentRepository } from "../db/repositories/agent";

const PHASE_ARTIFACT_TYPE: Record<string, "spec" | "plan" | "code" | "report"> = {
  brainstorming: "spec",
  planning: "plan",
  implementing: "code",
  finishing: "report",
};

const PHASE_TASK_DESCRIPTION: Record<string, string> = {
  brainstorming: "Based on the project description, generate a concise requirements specification. Focus on key features, constraints, and success criteria.",
  planning: "Based on the requirements specification, create an implementation plan. Include architecture decisions, task breakdown, and technology choices.",
  implementing: "Based on the implementation plan, generate the core code. Focus on the main functionality described in the plan.",
  finishing: "Generate a summary report of the project. Include what was built, key decisions made, and any remaining work.",
};

export class WorkflowRunner {
  private taskRepo: TaskRepository;
  private artifactRepo: ArtifactRepository;
  private gateRepo: GateRepository;
  private projectRepo: ProjectRepository;
  private runRepo: WorkflowRunRepository;
  private workflowRepo: WorkflowRepository;
  private agentRepo: AgentRepository;

  constructor(
    private db: DB,
    private engine: WorkflowEngine,
    private runtime: AgentRuntime,
    private projectId: string,
    private workflowId: string,
  ) {
    this.taskRepo = new TaskRepository(db);
    this.artifactRepo = new ArtifactRepository(db);
    this.gateRepo = new GateRepository(db);
    this.projectRepo = new ProjectRepository(db);
    this.runRepo = new WorkflowRunRepository(db);
    this.workflowRepo = new WorkflowRepository(db);
    this.agentRepo = new AgentRepository(db);
  }

  async run(runId: string): Promise<void> {
    try {
      const taskRecords = this.createDefaultTasks();
      const schedulableTasks: SchedulableTask[] = taskRecords.map(t => ({
        id: t.id,
        dependsOn: (t.dependsOn as string[]) || [],
        status: "pending",
      }));
      const scheduler = new TaskScheduler(schedulableTasks);

      this.engine.start();
      this.workflowRepo.updateStatus(this.workflowId, "running");

      let previousArtifactContent = "";
      const project = this.projectRepo.findById(this.projectId);
      const projectDescription = project?.description || project?.name || "Software project";

      for (const phase of PHASE_ORDER) {
        const ready = scheduler.getReady();
        const phaseTask = ready.find(t => {
          const dbTask = this.taskRepo.findById(t.id);
          return dbTask && dbTask.title.startsWith(phase);
        });

        if (phaseTask) {
          this.taskRepo.updateStatus(phaseTask.id, "running");
          const context = phase === "brainstorming"
            ? `Project: ${projectDescription}`
            : previousArtifactContent;

          const result = await this.executeTask(phaseTask.id, runId, phase, context);
          previousArtifactContent = result;

          this.taskRepo.updateStatus(phaseTask.id, "completed");
          scheduler.markStatus(phaseTask.id, "completed");

          // Save artifact
          const artifactType = PHASE_ARTIFACT_TYPE[phase];
          this.artifactRepo.create({
            projectId: this.projectId,
            type: artifactType,
            name: `${phase}-output`,
            content: result,
            producedBy: phaseTask.id,
          });
        }

        // Evaluate gate and advance (skip for last phase)
        if (phase !== "finishing") {
          this.evaluateGateAndAdvance(phase);
        }
      }

      this.engine.complete();
      this.projectRepo.update(this.projectId, { phase: "finishing" });
      this.workflowRepo.updateStatus(this.workflowId, "completed");
      this.runRepo.complete(runId, "completed");
    } catch (err) {
      this.engine.fail(String(err));
      this.workflowRepo.updateStatus(this.workflowId, "failed");
      this.runRepo.complete(runId, "failed");
      throw err;
    }
  }

  private createDefaultTasks() {
    const tasks: Array<ReturnType<TaskRepository["create"]>> = [];
    let prevId: string | undefined;

    for (const phase of PHASE_ORDER) {
      const task = this.taskRepo.create({
        workflowId: this.workflowId,
        title: `${phase}:generate-${PHASE_ARTIFACT_TYPE[phase]}`,
        description: PHASE_TASK_DESCRIPTION[phase],
        dependsOn: prevId ? [prevId] : [],
      });
      tasks.push(task);
      prevId = task.id;
    }
    return tasks;
  }

  private async executeTask(taskId: string, runId: string, phase: string, context: string): Promise<string> {
    const agent = this.agentRepo.findAll().find(a => a.status === "idle");
    if (!agent) throw new Error("No idle agent available");

    const agentConfig = {
      id: agent.id,
      name: agent.name,
      role: agent.role,
      systemPrompt: agent.systemPrompt,
      tools: (agent.tools as string[]) || [],
      llmConfig: (agent.llmConfig as { provider: string; model: string; temperature: number; maxTokens: number }) || {
        provider: "anthropic",
        model: "claude-sonnet-4-6",
        temperature: 0.7,
        maxTokens: 4096,
      },
    };

    this.taskRepo.updateStatus(taskId, "running");
    this.agentRepo.updateStatus(agent.id, "running");
    this.runtime.spawn(agentConfig);

    return new Promise<string>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timeout);
        this.runtime.removeListener("message", handler);
        this.runtime.kill(agent.id);
        this.agentRepo.updateStatus(agent.id, "idle");
      };

      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error(`Task ${taskId} timed out after 60s`));
      }, 60000);

      const handler = (agentId: string, msg: AgentIPCMessage) => {
        if (agentId !== agent.id) return;

        if (msg.type === "task_complete") {
          cleanup();
          resolve((msg.payload.result as string) || "");
        }

        if (msg.type === "task_error") {
          cleanup();
          reject(new Error((msg.payload.error as string) || "Task failed"));
        }
      };

      this.runtime.on("message", handler);

      this.runtime.send(agent.id, {
        type: "task_assign",
        payload: {
          taskId,
          description: PHASE_TASK_DESCRIPTION[phase],
          context,
        },
      });
    });
  }

  private evaluateGateAndAdvance(currentPhase: WorkflowPhase): void {
    const gates = this.gateRepo.findByWorkflow(this.workflowId);
    const gate = gates.find(g => g.fromPhase === currentPhase);
    if (!gate) {
      // No gate defined — auto-advance
      const idx = PHASE_ORDER.indexOf(currentPhase);
      if (idx < PHASE_ORDER.length - 1) {
        this.engine.passGate(currentPhase);
        this.projectRepo.update(this.projectId, { phase: PHASE_ORDER[idx + 1] });
      }
      return;
    }

    const conditions = (gate.conditions as GateCondition[]) || [];
    const artifactType = PHASE_ARTIFACT_TYPE[currentPhase];
    const artifacts = this.artifactRepo.findByProjectAndType(this.projectId, artifactType);

    const updatedConditions = conditions.map(c => {
      if (c.type === "artifact_exists" && artifacts.length > 0) {
        return { ...c, met: true };
      }
      return c;
    });

    this.gateRepo.updateConditions(gate.id, updatedConditions);
    const status = GateChecker.evaluate(updatedConditions);
    this.gateRepo.updateStatus(gate.id, status);

    if (status === "passed") {
      const idx = PHASE_ORDER.indexOf(currentPhase);
      if (idx < PHASE_ORDER.length - 1) {
        this.engine.passGate(currentPhase);
        this.projectRepo.update(this.projectId, { phase: PHASE_ORDER[idx + 1] });
      }
    } else if (status === "failed") {
      throw new Error(`Gate failed for phase ${currentPhase}`);
    }
  }
}
```

- [ ] **Step 2: Verify no TypeScript errors**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/lib/orchestrator/runner.ts
git commit -m "feat: add WorkflowRunner to orchestrate full execution pipeline"
```

---

## Task 5: Artifacts API Endpoint + Run API Update

**Files:**
- Create: `src/app/api/projects/[id]/artifacts/route.ts`
- Modify: `src/app/api/workflows/[id]/run/route.ts`

- [ ] **Step 1: Create artifacts GET endpoint**

```typescript
// src/app/api/projects/[id]/artifacts/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = new ArtifactRepository(getDb());
  const artifacts = repo.findByProject(id);
  // Strip content to keep polling lightweight
  const summary = artifacts.map(({ content, ...rest }) => rest);
  return NextResponse.json(summary);
}
```

- [ ] **Step 2: Update Run API to start WorkflowRunner**

Replace `src/app/api/workflows/[id]/run/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { AgentRuntime } from "@/lib/agents/runtime";
import { WorkflowRunner } from "@/lib/orchestrator/runner";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const wf = new WorkflowRepository(db).findById(id);
  if (!wf) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  const run = new WorkflowRunRepository(db).create({ projectId: wf.projectId, workflowId: id });

  const engine = new WorkflowEngine(id);
  const runtime = new AgentRuntime();
  const runner = new WorkflowRunner(db, engine, runtime, wf.projectId, id);

  // Fire and forget — runner updates DB status as it progresses
  runner.run(run.id).catch((err) => {
    console.error(`Workflow run ${run.id} failed:`, err);
    new WorkflowRunRepository(db).complete(run.id, "failed");
  });

  return NextResponse.json(run, { status: 201 });
}
```

- [ ] **Step 3: Verify no TypeScript errors**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/app/api/projects/[id]/artifacts/route.ts src/app/api/workflows/[id]/run/route.ts
git commit -m "feat: add artifacts API and wire up WorkflowRunner in run endpoint"
```

---

## Task 6: Project Detail Page Polling

**Files:**
- Modify: `src/app/project/[id]/page.tsx`

- [ ] **Step 1: Add polling for project state, workflow status, and artifacts**

Replace `src/app/project/[id]/page.tsx`:

```tsx
"use client";
import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import { PhaseSidebar } from "@/components/workflow/phase-sidebar";
import { AgentPanel } from "@/components/workflow/agent-panel";
import { WorkflowCanvas } from "@/components/workflow/canvas";

interface Project { id: string; name: string; phase: string; workflowId: string | null; }
interface Artifact { id: string; type: string; name: string; content: string; createdAt: string; }
interface Workflow { id: string; status: string; }

export default function ProjectPage() {
  const params = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [workflowStatus, setWorkflowStatus] = useState<string>("idle");

  const fetchProject = useCallback(async () => {
    if (!params.id) return;
    const res = await fetch(`/api/projects/${params.id}`);
    if (res.ok) {
      const p = await res.json();
      setProject(p);
      return p;
    }
  }, [params.id]);

  const fetchArtifacts = useCallback(async () => {
    if (!params.id) return;
    const res = await fetch(`/api/projects/${params.id}/artifacts`);
    if (res.ok) setArtifacts(await res.json());
  }, [params.id]);

  const fetchWorkflowStatus = useCallback(async (wfId: string) => {
    // Note: GET /api/workflows/[id] returns full graph (nodes+edges). Acceptable for now;
    // optimize later with a lightweight /status endpoint if polling becomes a bottleneck.
    const res = await fetch(`/api/workflows/${wfId}`);
    if (res.ok) {
      const wf: Workflow = await res.json();
      setWorkflowStatus(wf.status);
      return wf.status;
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchProject();
    fetchArtifacts();
  }, [fetchProject, fetchArtifacts]);

  // Polling every 3s while workflow is running
  useEffect(() => {
    if (!project?.workflowId) return;
    if (workflowStatus === "completed" || workflowStatus === "failed") return;

    const interval = setInterval(async () => {
      const p = await fetchProject();
      await fetchArtifacts();
      if (p?.workflowId) {
        const status = await fetchWorkflowStatus(p.workflowId);
        if (status === "completed" || status === "failed") {
          clearInterval(interval);
        }
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [project?.workflowId, workflowStatus, fetchProject, fetchArtifacts, fetchWorkflowStatus]);

  if (!project) return <div className="flex-1 flex items-center justify-center text-slate-500">Loading...</div>;

  return (
    <div className="flex-1 flex">
      <PhaseSidebar currentPhase={project.phase} gates={[]} artifacts={artifacts} />
      <div className="flex-1 bg-slate-900 relative">
        <div className="absolute top-2 left-2 flex gap-1 z-10">
          <button className="text-xs bg-slate-800 text-blue-400 px-2 py-1 rounded border border-blue-600">Canvas</button>
          <button className="text-xs bg-slate-800 text-slate-400 px-2 py-1 rounded">Chat</button>
          <button className="text-xs bg-slate-800 text-slate-400 px-2 py-1 rounded">Monitor</button>
        </div>
        <WorkflowCanvas currentPhase={project.phase} />
      </div>
      <AgentPanel agents={[]} logs={[]} />
    </div>
  );
}
```

Note: The `PhaseSidebar` component currently accepts `artifacts` as a prop. Check its interface — if it expects `artifacts: []` as an empty array type, the `Artifact[]` data should be compatible since it's passed as-is. If there's a type mismatch, adjust the prop type in `phase-sidebar.tsx` to accept `{ id: string; type: string; name: string; content: string; createdAt: string }[]`.

- [ ] **Step 2: Verify no TypeScript errors**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors (may need to adjust PhaseSidebar prop types)

- [ ] **Step 3: Commit**

```bash
git add src/app/project/[id]/page.tsx
git commit -m "feat: add polling for project phase, workflow status, and artifacts"
```

---

## Task 7: E2E Tests — Documentation Page + Full Workflow

**Files:**
- Modify: `e2e/app.spec.ts`

- [ ] **Step 1: Add documentation page E2E tests**

Append to `e2e/app.spec.ts`:

```typescript
// ============================================================
// 5. 文档页面
// ============================================================

test.describe("Documentation Page", () => {
  test("header shows docs link and navigates to /docs", async ({ page }) => {
    await page.goto("/");
    const docsLink = page.getByRole("link", { name: "使用文档" });
    await expect(docsLink).toBeVisible();
    await docsLink.click();
    await page.waitForURL("/docs");
    await expect(page.getByRole("heading", { name: "使用文档" })).toBeVisible();
  });

  test("renders all three sections with anchor nav", async ({ page }) => {
    await page.goto("/docs");
    // 锚点导航
    await expect(page.getByRole("link", { name: "端到端使用流程" })).toBeVisible();
    await expect(page.getByRole("link", { name: "界面功能介绍" })).toBeVisible();
    await expect(page.getByRole("link", { name: "常见问题" })).toBeVisible();
  });

  test("shows all 7 steps in guide section", async ({ page }) => {
    await page.goto("/docs");
    await expect(page.getByText("创建项目")).toBeVisible();
    await expect(page.getByText("进入项目")).toBeVisible();
    await expect(page.getByText("了解工作流阶段")).toBeVisible();
    await expect(page.getByText("查看画布")).toBeVisible();
    await expect(page.getByText("管理 Agent")).toBeVisible();
    await expect(page.getByText("运行工作流")).toBeVisible();
    await expect(page.getByText("查看产出物")).toBeVisible();
  });

  test("shows UI introduction section", async ({ page }) => {
    await page.goto("/docs");
    await expect(page.locator("#ui").getByText("首页")).toBeVisible();
    await expect(page.locator("#ui").getByText("项目详情页")).toBeVisible();
  });

  test("FAQ accordion expands and collapses", async ({ page }) => {
    await page.goto("/docs");
    const question = page.getByText("如何配置 API 密钥？");
    await expect(question).toBeVisible();

    // 点击展开
    await question.click();
    await expect(page.getByText("点击页面右上角的「API Keys」按钮")).toBeVisible();

    // 再次点击折叠
    await question.click();
    await expect(page.getByText("点击页面右上角的「API Keys」按钮")).not.toBeVisible();
  });
});
```

- [ ] **Step 2: Add full workflow E2E test**

Continue appending to `e2e/app.spec.ts`:

```typescript
// ============================================================
// 6. 端到端全流程验证
// ============================================================

test.describe("End-to-End Workflow", () => {
  test("full workflow: create project, run workflow, verify artifacts", async ({ page, request }) => {
    test.setTimeout(180000); // 180s for LLM calls

    // 1. 创建项目
    await page.goto("/");
    const projectName = `E2E Full Flow ${Date.now()}`;
    await page.getByPlaceholder("New project name...").fill(projectName);
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 5000 });

    // 2. 进入项目详情页
    await page.getByText(projectName).click();
    await page.waitForURL(/\/project\//);
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });

    // 3. 验证三栏布局
    await expect(page.getByText("Phases")).toBeVisible();
    await expect(page.getByText("Agents")).toBeVisible();
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 10000 });

    // 4. 获取 projectId 和 workflowId
    const url = page.url();
    const projectId = url.split("/project/")[1];

    const projectRes = await request.get(`/api/projects/${projectId}`);
    const projectData = await projectRes.json();
    const workflowId = projectData.workflowId;

    // 5. 通过 API 创建 Agent
    const agentRes = await request.post("/api/agents", {
      data: {
        name: "E2E Test Agent",
        role: "developer",
        systemPrompt: "You are a helpful AI assistant. Keep responses concise (under 200 words).",
        llmConfig: {
          provider: "anthropic",
          model: "claude-sonnet-4-6",
          temperature: 0.7,
          maxTokens: 1024,
        },
        tools: [],
      },
    });
    expect(agentRes.status()).toBe(201);

    // 6. 触发工作流运行
    expect(workflowId).toBeTruthy();
    const runRes = await request.post(`/api/workflows/${workflowId}/run`);
    expect(runRes.status()).toBe(201);
    const runData = await runRes.json();
    expect(runData.status).toBe("running");

    // 7. 轮询等待工作流完成（最多 120s）
    let workflowCompleted = false;
    const startTime = Date.now();
    while (Date.now() - startTime < 120000) {
      const statusRes = await request.get(`/api/workflows/${workflowId}`);
      if (statusRes.ok()) {
        const wf = await statusRes.json();
        if (wf.status === "completed") {
          workflowCompleted = true;
          break;
        }
        if (wf.status === "failed") {
          throw new Error("Workflow failed");
        }
      }
      await page.waitForTimeout(3000);
    }
    expect(workflowCompleted).toBe(true);

    // 8. 验证产出物生成
    const artifactsRes = await request.get(`/api/projects/${projectId}/artifacts`);
    expect(artifactsRes.status()).toBe(200);
    const artifacts = await artifactsRes.json();
    expect(artifacts.length).toBeGreaterThanOrEqual(1);

    // 验证至少有 spec 类型的产出物
    const specArtifact = artifacts.find((a: { type: string }) => a.type === "spec");
    expect(specArtifact).toBeTruthy();
    expect(specArtifact.content.length).toBeGreaterThan(0);

    // 9. 验证项目阶段已推进
    const updatedProjectRes = await request.get(`/api/projects/${projectId}`);
    const updatedProject = await updatedProjectRes.json();
    expect(updatedProject.phase).not.toBe("brainstorming");

    // 10. 回到首页验证项目状态
    await page.goto("/");
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 5000 });
  });
});
```

- [ ] **Step 3: Verify no TypeScript errors in test file**

Run: `npx tsc --noEmit --pretty 2>&1 | head -20`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add e2e/app.spec.ts
git commit -m "feat: add docs page and full workflow E2E tests"
```

---

## Task 8: Build Verification

- [ ] **Step 1: Run TypeScript check**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 2: Run ESLint**

Run: `npm run lint`
Expected: No errors (or only pre-existing warnings)

- [ ] **Step 3: Run unit tests**

Run: `npm test -- --run`
Expected: All existing tests pass

- [ ] **Step 4: Build the application**

Run: `npm run build`
Expected: Build succeeds

- [ ] **Step 5: Final commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: address build/lint issues"
```
