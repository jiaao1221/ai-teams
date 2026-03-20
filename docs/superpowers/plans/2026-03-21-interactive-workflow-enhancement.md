# Interactive Workflow Enhancement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add chat-based brainstorming, mandatory human gate approval, fixed design-doc validation, and a light theme to the workflow UI without regressing the existing V1 workflow runner.

**Architecture:** Persist pause/resume state in SQLite and resume by re-invoking the runner from API routes instead of holding a long-lived in-memory Promise. Keep route handlers thin by extracting reusable orchestration helpers for brainstorming chat and human gate decisions, then update the project page to surface paused states, chat, and modal-based approval.

**Tech Stack:** Next.js 16 App Router route handlers, React 19 client components, Drizzle + better-sqlite3, Vitest, existing Anthropic provider, CSS variables + Tailwind utilities

---

## File Structure Map

### Data model / repositories
- Modify: `src/lib/db/schema.ts` — add gate evaluation / human decision columns.
- Modify: `src/lib/db/repositories/gate.ts` — read/write `evalResult`, `humanDecision`, `humanFeedback`; add waiting-human lookup helpers.
- Modify: `src/lib/db/repositories/message.ts` — add run-level message queries for brainstorming chat.
- Modify: `src/lib/db/repositories/workflow-run.ts` — add active/paused run lookup helpers.
- Modify: `src/lib/db/repositories/artifact.ts` — add latest artifact lookup helpers for resume.
- Modify: `src/lib/db/repositories/agent.ts` — add/find synthetic brainstorming agent helper.
- Create: `drizzle/0004_<generated>.sql` — generated migration for new gate columns.
- Create: `drizzle/meta/0004_snapshot.json` — generated Drizzle snapshot.

### Orchestrator / shared logic
- Create: `src/lib/shared/doc-templates.ts` — fixed brainstorming design-doc template.
- Create: `src/lib/orchestrator/brainstorm-chat.ts` — chat prompt assembly, readiness marker parsing, spec generation.
- Create: `src/lib/orchestrator/human-loop.ts` — DB-backed helpers for paused workflows, gate decisions, and resume context.
- Modify: `src/lib/orchestrator/gate-evaluator.ts` — 8-section validation + applicable-check failure logic.
- Modify: `src/lib/orchestrator/runner.ts` — split into start/resume flows, pause on brainstorming, pause on human gate, continue from persisted state.

### API routes
- Create: `src/app/api/workflows/[id]/chat/route.ts` — GET/POST brainstorming chat.
- Create: `src/app/api/workflows/[id]/chat/generate/route.ts` — generate spec artifact and resume workflow.
- Create: `src/app/api/workflows/[id]/gates/[gateId]/approve/route.ts` — approve gate and resume.
- Create: `src/app/api/workflows/[id]/gates/[gateId]/reject/route.ts` — reject gate and resume with feedback.
- Modify: `src/app/api/workflows/[id]/gates/route.ts` — include eval/human decision details.
- Modify: `src/app/api/workflows/[id]/run/route.ts` — call new runner entrypoint and preserve paused-state semantics.

### Frontend
- Create: `src/components/workflow/chat-panel.tsx` — brainstorming conversation UI.
- Create: `src/components/workflow/gate-approval-modal.tsx` — modal with expandable rule details and approve/reject actions.
- Modify: `src/app/project/[id]/page.tsx` — new `chat` tab, paused-state handling, modal wiring, SSE/polling changes.
- Modify: `src/components/workflow/phase-sidebar.tsx` — richer gate rows and reopen modal behavior.
- Modify: `src/components/workflow/agent-panel.tsx` — subscribe during `paused`, color fixes.
- Modify: `src/components/workflow/canvas.tsx` — render waiting-human gate status.
- Modify: `src/components/workflow/nodes/gate-node.tsx` — lighter status colors.
- Modify: `src/components/workflow/nodes/phase-node.tsx` — lighter status colors.
- Modify: `src/hooks/use-sse.ts` — no API change, but keep behavior stable for `paused` status callers.
- Modify: `src/app/globals.css` — switch to light palette and component tokens.
- Modify: `src/app/layout.tsx`
- Modify: `src/app/page.tsx`
- Modify: `src/components/common/header.tsx`
- Modify: `src/app/docs/page.tsx`
- Modify: `src/components/docs/faq-accordion.tsx`

### Tests
- Modify: `tests/lib/db/repositories/gate.test.ts`
- Modify: `tests/lib/db/repositories/message.test.ts`
- Modify: `tests/lib/db/repositories/workflow-run.test.ts`
- Modify: `tests/lib/db/repositories/agent.test.ts`
- Modify: `tests/orchestrator/gate-evaluator.test.ts`
- Create: `tests/orchestrator/brainstorm-chat.test.ts`
- Create: `tests/orchestrator/human-loop.test.ts`
- Create: `tests/orchestrator/runner-human-loop.test.ts`

## Testing Strategy

- Use **Vitest TDD** for repository and orchestrator changes.
- Do **not** add `@testing-library/react` in this feature. The repo has no existing DOM test harness, and adding one is unnecessary scope creep for this change.
- For UI work, rely on `npm run build` plus targeted manual smoke in the browser after backend flows are passing.
- Important runtime constraint: `src/app/api/workflows/[id]/run/route.ts` sets `maxDuration = 300`, so pausing must **return** and persist state. Do not implement a forever-waiting Promise inside a route handler.

---

### Task 1: Extend schema and repository helpers for paused human-loop state

**Files:**
- Modify: `src/lib/db/schema.ts`
- Modify: `src/lib/db/repositories/gate.ts`
- Modify: `src/lib/db/repositories/message.ts`
- Modify: `src/lib/db/repositories/workflow-run.ts`
- Modify: `src/lib/db/repositories/artifact.ts`
- Modify: `src/lib/db/repositories/agent.ts`
- Modify: `tests/lib/db/repositories/gate.test.ts`
- Modify: `tests/lib/db/repositories/message.test.ts`
- Modify: `tests/lib/db/repositories/workflow-run.test.ts`
- Modify: `tests/lib/db/repositories/agent.test.ts`
- Test: `tests/lib/db/repositories/gate.test.ts`
- Test: `tests/lib/db/repositories/message.test.ts`
- Test: `tests/lib/db/repositories/workflow-run.test.ts`
- Test: `tests/lib/db/repositories/agent.test.ts`

- [ ] **Step 1: Write failing repository tests for gate evaluation metadata**

```ts
it("stores evalResult and human decision metadata", () => {
  const gate = repo.create({ workflowId, name: "G1", type: "hybrid", fromPhase: "brainstorming", toPhase: "planning", conditions: [] });
  repo.updateEvalResult(gate.id, { passed: false, average: 2.7, structureErrors: ["missing section"], scores: [], feedback: "fix it" });
  const updated = repo.updateHumanDecision(gate.id, "rejected", "needs clearer requirements");
  expect(updated.humanDecision).toBe("rejected");
  expect(JSON.parse(updated.evalResult!)).toMatchObject({ average: 2.7 });
});
```

- [ ] **Step 2: Write failing repository tests for run-level chat lookup and paused-run helpers**

```ts
it("finds messages by run regardless of agent", () => {
  repo.append({ agentId, runId, role: "user", content: "hello", tokenCount: 1 });
  expect(repo.findByRun(runId)).toHaveLength(1);
});

it("finds the latest paused run for a workflow", () => {
  const run = runRepo.create({ projectId, workflowId });
  runRepo.updateStatus(run.id, "paused");
  expect(runRepo.findLatestByWorkflow(workflowId)?.status).toBe("paused");
});
```

- [ ] **Step 3: Run targeted tests to verify they fail**

Run: `npx vitest run tests/lib/db/repositories/gate.test.ts tests/lib/db/repositories/message.test.ts tests/lib/db/repositories/workflow-run.test.ts tests/lib/db/repositories/agent.test.ts`

Expected: FAIL with missing repository methods / missing schema fields.

- [ ] **Step 4: Implement schema and repository changes**

```ts
// schema.ts
evalResult: text("eval_result"),
humanDecision: text("human_decision", { enum: ["approved", "rejected"] }),
humanFeedback: text("human_feedback"),

// message.ts
findByRun(runId: string) {
  return this.db.select().from(messages).where(eq(messages.runId, runId)).all();
}

// workflow-run.ts
findLatestByWorkflow(workflowId: string) {
  return this.db.select().from(workflowRuns)
    .where(eq(workflowRuns.workflowId, workflowId))
    .orderBy(desc(workflowRuns.startedAt))
    .get();
}
```

Also add:
- `GateRepository.updateEvalResult(id, evalResult)`
- `GateRepository.updateHumanDecision(id, decision, feedback?)`
- `GateRepository.findWaitingHuman(workflowId)`
- `ArtifactRepository.findLatestByProjectAndType(projectId, type)`
- `AgentRepository.findByName(name)` and `findOrCreateBrainstormAgent(llmConfig)`

- [ ] **Step 5: Generate and inspect the migration**

Run: `npm run db:generate`

Expected: PASS and create new files under `drizzle/` and `drizzle/meta/`.

- [ ] **Step 6: Apply the migration to the development database**

Run: `npm run db:migrate`

Expected: PASS and the local SQLite database gains the new `gates.eval_result`, `gates.human_decision`, and `gates.human_feedback` columns.

- [ ] **Step 7: Run the repository tests again**

Run: `npx vitest run tests/lib/db/repositories/gate.test.ts tests/lib/db/repositories/message.test.ts tests/lib/db/repositories/workflow-run.test.ts tests/lib/db/repositories/agent.test.ts`

Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/lib/db/schema.ts src/lib/db/repositories/gate.ts src/lib/db/repositories/message.ts src/lib/db/repositories/workflow-run.ts src/lib/db/repositories/artifact.ts src/lib/db/repositories/agent.ts tests/lib/db/repositories/gate.test.ts tests/lib/db/repositories/message.test.ts tests/lib/db/repositories/workflow-run.test.ts tests/lib/db/repositories/agent.test.ts drizzle

git commit -m "feat: persist human gate review state"
```

---

### Task 2: Add the fixed design-doc template and update gate validation rules

**Files:**
- Create: `src/lib/shared/doc-templates.ts`
- Modify: `src/lib/orchestrator/gate-evaluator.ts`
- Modify: `tests/orchestrator/gate-evaluator.test.ts`
- Test: `tests/orchestrator/gate-evaluator.test.ts`

- [ ] **Step 1: Write failing tests for the new brainstorming template contract**

```ts
it("fails brainstorming gate when template sections are missing", async () => {
  const result = await evaluator.evaluate("brainstorming", "planning", "## 1. 项目概述\nonly one section", "Test project");
  expect(result.structureErrors).toContain("缺少「2. 用户故事 / 用例」章节");
});

it("treats tests as non-applicable for brainstorming gates", async () => {
  const result = await evaluator.evaluate("brainstorming", "planning", invalidDoc, "Test project");
  expect(result.testResult).toBeUndefined();
});
```

- [ ] **Step 2: Run the gate evaluator test file to verify it fails**

Run: `npx vitest run tests/orchestrator/gate-evaluator.test.ts`

Expected: FAIL because the evaluator still looks for `需求/约束/成功标准` only.

- [ ] **Step 3: Add the shared doc template constant**

```ts
export const DESIGN_DOC_TEMPLATE = `# {项目名称} - 产品设计文档

## 1. 项目概述
...
## 2. 用户故事 / 用例
...
## 8. 成功标准
...`;
```

Keep the template in one place so both the generation route and the gate evaluator reference the same section contract.

- [ ] **Step 4: Implement the new gate validation logic**

```ts
const requiredSections = [
  { pattern: /##\s*1\.\s*项目概述/, name: "1. 项目概述" },
  { pattern: /##\s*2\.\s*用户故事/, name: "2. 用户故事 / 用例" },
  // ... through section 8
];

const applicableChecks = [structurePassed, scorePassed, spec.runTests ? testsPassed : undefined].filter(v => v !== undefined);
const allApplicableFailed = applicableChecks.every(v => v === false);
```

Also validate:
- at least one `作为...我希望...以便...` story
- `P0/P1/P2` priority markers

- [ ] **Step 5: Re-run the gate evaluator tests**

Run: `npx vitest run tests/orchestrator/gate-evaluator.test.ts`

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/shared/doc-templates.ts src/lib/orchestrator/gate-evaluator.ts tests/orchestrator/gate-evaluator.test.ts

git commit -m "feat: enforce the interactive design-doc template"
```

---

### Task 3: Build reusable brainstorming chat and human-loop orchestration helpers

**Files:**
- Create: `src/lib/orchestrator/brainstorm-chat.ts`
- Create: `src/lib/orchestrator/human-loop.ts`
- Create: `tests/orchestrator/brainstorm-chat.test.ts`
- Create: `tests/orchestrator/human-loop.test.ts`
- Test: `tests/orchestrator/brainstorm-chat.test.ts`
- Test: `tests/orchestrator/human-loop.test.ts`

- [ ] **Step 1: Write failing tests for chat marker parsing and spec generation prompt assembly**

```ts
it("returns readyToGenerate when the assistant emits the marker", async () => {
  provider.chat = vi.fn().mockResolvedValue({ content: "信息足够了 [READY_TO_GENERATE]", tokenUsage: { input: 1, output: 1 }, finishReason: "stop" });
  const result = await service.sendMessage({ workflowId, message: "继续" });
  expect(result.readyToGenerate).toBe(true);
  expect(result.reply).toBe("信息足够了");
});
```

- [ ] **Step 2: Write failing tests for paused workflow resume context**

```ts
it("loads paused gate review context from persisted DB state", () => {
  gateRepo.updateStatus(gate.id, "waiting_human");
  gateRepo.updateEvalResult(gate.id, evalResult);
  expect(getPausedGateContext(db, workflowId)?.gate.id).toBe(gate.id);
});
```

- [ ] **Step 3: Run both new test files to verify they fail**

Run: `npx vitest run tests/orchestrator/brainstorm-chat.test.ts tests/orchestrator/human-loop.test.ts`

Expected: FAIL because the helper modules do not exist yet.

- [ ] **Step 4: Implement the brainstorming chat service**

```ts
export class BrainstormChatService {
  async sendMessage({ workflowId, message, apiKey }: SendMessageInput) {
    const run = this.runs.findLatestByWorkflow(workflowId);
    const brainstormAgent = this.agents.findOrCreateBrainstormAgent(llmConfig);
    this.messages.append({ agentId: brainstormAgent.id, runId: run.id, role: "user", content: message, tokenCount: 0 });

    const response = await this.provider(apiKey).chat({
      model,
      temperature: 0.7,
      maxTokens: 4096,
      messages: buildConversation(systemPrompt, this.messages.findByRun(run.id)),
    });

    const readyToGenerate = response.content.includes("[READY_TO_GENERATE]");
    const cleanReply = response.content.replace(/\s*\[READY_TO_GENERATE\]\s*/g, "").trim();
    this.messages.append({ agentId: brainstormAgent.id, runId: run.id, role: "assistant", content: cleanReply, tokenCount: response.tokenUsage.output });
    if (readyToGenerate) {
      this.events.append({ workflowId, runId: run.id, type: "brainstorm_ready_to_generate", payload: { ready: true } });
    }
    return { reply: cleanReply, readyToGenerate };
  }
}
```

The service must also expose `getConversation(workflowId)` that returns persisted chat history plus a DB-backed `readyToGenerate` boolean derived from `workflow_events` (`brainstorm_ready_to_generate`) so refresh/reload restores the button state.
- [ ] **Step 5: Implement the human-loop DB helpers**

```ts
export function getPausedGateContext(db: DB, workflowId: string) {
  const gate = new GateRepository(db).findWaitingHuman(workflowId);
  const run = new WorkflowRunRepository(db).findLatestByWorkflow(workflowId);
  return gate && run ? { gate, run } : null;
}
```

The helper should only read persisted state. Do **not** keep a long-lived Promise registry as the primary mechanism.

- [ ] **Step 6: Re-run the new orchestration tests**

Run: `npx vitest run tests/orchestrator/brainstorm-chat.test.ts tests/orchestrator/human-loop.test.ts`

Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/lib/orchestrator/brainstorm-chat.ts src/lib/orchestrator/human-loop.ts tests/orchestrator/brainstorm-chat.test.ts tests/orchestrator/human-loop.test.ts

git commit -m "feat: add reusable human-loop orchestration helpers"
```

---

### Task 4: Refactor the workflow runner into start/resume entrypoints

**Files:**
- Modify: `src/lib/orchestrator/runner.ts`
- Create: `tests/orchestrator/runner-human-loop.test.ts`
- Test: `tests/orchestrator/runner-human-loop.test.ts`

- [ ] **Step 1: Write a failing test for initial brainstorming pause**

```ts
it("pauses immediately at brainstorming and emits brainstorm_chat_started", async () => {
  await runner.start(run.id);
  expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
  expect(runRepo.findById(run.id)?.status).toBe("paused");
  expect(eventRepo.findByRun(run.id).some(e => e.type === "brainstorm_chat_started")).toBe(true);
});
```

- [ ] **Step 2: Write a failing test for gate waiting-human pause vs auto-retry**

```ts
it("pauses for human review when at least one applicable check passes", async () => {
  await runner.resumeAfterBrainstorming(run.id, validSpec);
  const gates = gateRepo.findByWorkflow(workflowId);
  expect(gates[0].status).toBe("waiting_human");
});
```

- [ ] **Step 3: Run the new runner test file to verify it fails**

Run: `npx vitest run tests/orchestrator/runner-human-loop.test.ts`

Expected: FAIL because `start()` / `resumeAfterBrainstorming()` / `resumeAfterGateDecision()` do not exist.

- [ ] **Step 4: Split `WorkflowRunner` into explicit start/resume methods**

```ts
export class WorkflowRunner {
  async start(runId: string) {
    this.ensureGateRecords();
    return this.pauseForBrainstorming(runId);
  }

  async resumeAfterBrainstorming(runId: string, specContent: string) {
    await this.storeArtifact("brainstorming", specContent, this.getBrainstormAgentId());
    return this.handleGateAndContinue(runId, "brainstorming", specContent);
  }

  async resumeAfterGateDecision(runId: string, gateId: string, decision: GateDecision) {
    return decision.approved
      ? this.continueFromPhase(runId, gate.toPhase)
      : this.retryFromPhase(runId, gate.fromPhase, decision.feedback);
  }
}
```

Key rules:
- create gate records only once per run
- set both workflow + workflowRun status to `paused` on human interaction
- return from the route after pausing; do not wait for user input in-process
- use latest persisted artifact to reconstruct `previousArtifact` when resuming

- [ ] **Step 5: Re-run the runner human-loop tests**

Run: `npx vitest run tests/orchestrator/runner-human-loop.test.ts`

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/orchestrator/runner.ts tests/orchestrator/runner-human-loop.test.ts

git commit -m "refactor: make workflow execution resumable"
```

---

### Task 5: Expose brainstorming chat and spec-generation API routes

**Files:**
- Create: `src/app/api/workflows/[id]/chat/route.ts`
- Create: `src/app/api/workflows/[id]/chat/generate/route.ts`
- Modify: `src/app/api/workflows/[id]/run/route.ts`
- Test: `tests/orchestrator/brainstorm-chat.test.ts`
- Test: `tests/orchestrator/runner-human-loop.test.ts`

- [ ] **Step 1: Add a failing service-level test for generated spec artifact creation and template usage**

```ts
it("creates a spec artifact from chat history using the shared template", async () => {
  const result = await service.generateSpec({ workflowId, apiKey: "test-key" });
  expect(result.content).toContain("## 1. 项目概述");
  expect(result.content).toContain("## 8. 成功标准");
  expect(result.content).not.toContain("[READY_TO_GENERATE]");
});
```

- [ ] **Step 2: Run the focused orchestration tests to verify the gap**

Run: `npx vitest run tests/orchestrator/brainstorm-chat.test.ts tests/orchestrator/runner-human-loop.test.ts`

Expected: FAIL until route-facing service behavior is wired up.

- [ ] **Step 3: Implement `GET/POST /chat` using `BrainstormChatService`**

```ts
export async function GET(_req: NextRequest, ctx: RouteContext<'/api/workflows/[id]/chat'>) {
  const { id } = await ctx.params;
  return NextResponse.json(await service.getConversation(id));
}

export async function POST(req: NextRequest, ctx: RouteContext<'/api/workflows/[id]/chat'>) {
  const { id } = await ctx.params;
  const { message } = await req.json();
  const apiKey = req.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;
  const result = await service.sendMessage({ workflowId: id, message, apiKey });
  return NextResponse.json(result);
}
```

The `GET` response must be the source of truth for reload-safe chat state:
- `messages`: persisted conversation from DB
- `readyToGenerate`: restored from persisted workflow event / DB-backed state

- [ ] **Step 4: Implement `POST /chat/generate` and update the run route to call `runner.start()`**

```ts
const { run } = getPausedBrainstormContext(db, id);
const spec = await service.generateSpec({ workflowId: id, apiKey });
await runner.resumeAfterBrainstorming(run.id, spec.content);
return NextResponse.json({ artifactId: spec.id, runId: run.id, status: "running" });
```

Implementation requirements:
- `generateSpec()` must build the prompt from persisted chat history in `messages`, prepend `DESIGN_DOC_TEMPLATE`, and strip any stored `[READY_TO_GENERATE]` marker from assistant content before sending to the LLM.
- The route must load the paused run/context from DB (`getPausedBrainstormContext`) instead of relying on in-memory state.

Also update `src/app/api/workflows/[id]/run/route.ts`:

```ts
const runner = new WorkflowRunner(db, wf.projectId, id, llmProvider, model);
runner.start(run.id).catch(console.error);
```

- [ ] **Step 5: Re-run the focused orchestration tests**

Run: `npx vitest run tests/orchestrator/brainstorm-chat.test.ts tests/orchestrator/runner-human-loop.test.ts`

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/api/workflows/[id]/chat/route.ts src/app/api/workflows/[id]/chat/generate/route.ts src/app/api/workflows/[id]/run/route.ts src/lib/orchestrator/brainstorm-chat.ts src/lib/orchestrator/runner.ts tests/orchestrator/brainstorm-chat.test.ts tests/orchestrator/runner-human-loop.test.ts

git commit -m "feat: add interactive brainstorming APIs"
```

---

### Task 6: Expose gate review APIs and enrich gate data responses

**Files:**
- Create: `src/app/api/workflows/[id]/gates/[gateId]/approve/route.ts`
- Create: `src/app/api/workflows/[id]/gates/[gateId]/reject/route.ts`
- Modify: `src/app/api/workflows/[id]/gates/route.ts`
- Modify: `src/lib/orchestrator/human-loop.ts`
- Modify: `src/lib/orchestrator/runner.ts`
- Test: `tests/orchestrator/human-loop.test.ts`
- Test: `tests/orchestrator/runner-human-loop.test.ts`

- [ ] **Step 1: Write failing tests for approve/reject resume behavior**

```ts
it("approves a waiting-human gate and continues to the next phase", async () => {
  await runner.resumeAfterGateDecision(run.id, gate.id, { approved: true });
  expect(projectRepo.findById(projectId)?.phase).toBe("planning");
});

it("rejects a waiting-human gate and records human feedback", async () => {
  await runner.resumeAfterGateDecision(run.id, gate.id, { approved: false, feedback: "补充成功标准" });
  expect(gateRepo.findById(gate.id)?.humanFeedback).toBe("补充成功标准");
});
```

- [ ] **Step 2: Run the human-loop tests to confirm failure**

Run: `npx vitest run tests/orchestrator/human-loop.test.ts tests/orchestrator/runner-human-loop.test.ts`

Expected: FAIL because approve/reject flows are not wired.

- [ ] **Step 3: Implement approve/reject routes and gate list enrichment**

```ts
// gates/[gateId]/approve/route.ts
const { run, gate } = getPausedGateContext(db, workflowId, gateId);
await gateRepo.updateHumanDecision(gateId, "approved");
await runner.resumeAfterGateDecision(run.id, gateId, { approved: true });

// gates/route.ts
return NextResponse.json(gates.map(g => ({
  ...g,
  evalResult: g.evalResult ? JSON.parse(g.evalResult) : null,
})));
```

Implementation requirements:
- approve/reject routes must load the paused run and gate from DB before resuming the runner.
- reject routes must persist `humanFeedback` before calling `resumeAfterGateDecision(...)`.

- [ ] **Step 4: Re-run the human-loop tests**

Run: `npx vitest run tests/orchestrator/human-loop.test.ts tests/orchestrator/runner-human-loop.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/api/workflows/[id]/gates/[gateId]/approve/route.ts src/app/api/workflows/[id]/gates/[gateId]/reject/route.ts src/app/api/workflows/[id]/gates/route.ts src/lib/orchestrator/human-loop.ts src/lib/orchestrator/runner.ts tests/orchestrator/human-loop.test.ts tests/orchestrator/runner-human-loop.test.ts

git commit -m "feat: add human gate approval APIs"
```

---

### Task 7: Add the chat panel, gate approval modal, and paused-state project page flow

**Files:**
- Create: `src/components/workflow/chat-panel.tsx`
- Create: `src/components/workflow/gate-approval-modal.tsx`
- Modify: `src/app/project/[id]/page.tsx`
- Modify: `src/components/workflow/phase-sidebar.tsx`
- Modify: `src/components/workflow/agent-panel.tsx`
- Modify: `src/components/workflow/canvas.tsx`
- Modify: `src/components/workflow/nodes/gate-node.tsx`
- Modify: `src/components/workflow/nodes/phase-node.tsx`
- Modify: `src/hooks/use-sse.ts`

- [ ] **Step 1: Add the new project-page view state types and SSE conditions**

```ts
type ViewTab = "canvas" | "chat" | "artifacts" | "monitor";
const sseUrl = project?.workflowId && (workflowStatus === "running" || workflowStatus === "paused")
  ? `/api/workflows/${project.workflowId}/events/stream`
  : null;
```

- [ ] **Step 2: Create the chat panel component**

```tsx
export function ChatPanel({ messages, readyToGenerate, onSend, onGenerate, sending }: Props) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b p-4">
        <button className="btn btn-primary" disabled={!readyToGenerate && sending} onClick={onGenerate}>生成设计文档</button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">...</div>
      <form onSubmit={handleSubmit} className="border-t p-4">...</form>
    </div>
  );
}
```

- [ ] **Step 3: Create the gate approval modal component**

```tsx
export function GateApprovalModal({ gate, open, onApprove, onReject, busy }: Props) {
  return open ? (
    <div className="modal-overlay">
      <div className="modal-content">
        {/* summary */}
        {/* expandable structure / scores / test output */}
        {/* reject textarea + approve/reject buttons */}
      </div>
    </div>
  ) : null;
}
```

- [ ] **Step 4: Wire the project page to the new APIs and paused events**

Required behavior:
- on page load / reload, if the workflow is in `brainstorming` and status is `paused` or `running`, fetch `GET /api/workflows/[id]/chat` and initialize chat state from persisted DB-backed history
- auto-switch to `chat` when `brainstorm_chat_started` arrives
- open modal when `gate_waiting_human` arrives
- keep polling fallback active for `paused` as well as `running`
- disable the main “运行工作流” button while paused; paused workflows should be resumed only through chat/gate actions
- sidebar gate click reopens the modal with the selected gate details
- `readyToGenerate` must restore from the chat GET payload, not only from the latest in-memory POST response

- [ ] **Step 5: Run the build to catch type/runtime integration issues**

Run: `npm run build`

Expected: PASS

- [ ] **Step 6: Manual smoke test the paused chat and gate modal flow**

Run: `npm run dev`

Manual checklist:
1. Create/open a project and start a workflow.
2. Confirm the page switches to **聊天** and status changes to **已暂停**.
3. Send two chat messages and verify AI replies render without `[READY_TO_GENERATE]`.
4. Click **生成设计文档** and confirm a gate-review modal appears.
5. Reject once with a reason, then approve on the next pause.

Expected: the UI stays responsive, the SSE monitor continues updating during `paused`, and no full page reload is required.

- [ ] **Step 7: Commit**

```bash
git add src/components/workflow/chat-panel.tsx src/components/workflow/gate-approval-modal.tsx src/app/project/[id]/page.tsx src/components/workflow/phase-sidebar.tsx src/components/workflow/agent-panel.tsx src/components/workflow/canvas.tsx src/components/workflow/nodes/gate-node.tsx src/components/workflow/nodes/phase-node.tsx src/hooks/use-sse.ts

git commit -m "feat: add paused workflow chat and gate review UI"
```

---

### Task 8: Roll the application onto the light theme

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/app/layout.tsx`
- Modify: `src/app/page.tsx`
- Modify: `src/components/common/header.tsx`
- Modify: `src/app/docs/page.tsx`
- Modify: `src/components/docs/faq-accordion.tsx`
- Modify: `src/app/project/[id]/page.tsx`
- Modify: `src/components/workflow/phase-sidebar.tsx`
- Modify: `src/components/workflow/agent-panel.tsx`
- Modify: `src/components/workflow/canvas.tsx`
- Modify: `src/components/workflow/nodes/phase-node.tsx`
- Modify: `src/components/workflow/nodes/gate-node.tsx`

- [ ] **Step 1: Swap the global CSS variables to the approved light palette**

```css
:root {
  --surface-0: #f3f4f8;
  --surface-1: #ffffff;
  --surface-2: #ebedf5;
  --surface-3: #e0e3ed;
  --surface-4: #d0d4e0;
  --accent: #16a394;
  --text-primary: #1a1d27;
  --text-secondary: #555a70;
  --text-muted: #8890a8;
}
```

Also:
- remove or drastically reduce `body::before` noise
- update `btn-primary:hover`
- replace dark `box-shadow` values with light-theme shadows

- [ ] **Step 2: Replace hardcoded dark/rgba colors in component inline styles**

Examples to update:
- `src/app/project/[id]/page.tsx` error banner `rgba(248,113,113,0.1)`
- `src/components/workflow/agent-panel.tsx` status chip backgrounds
- `src/components/workflow/nodes/gate-node.tsx` / `phase-node.tsx` status backgrounds
- monitor event color `#a78bfa` if it no longer fits the light palette

- [ ] **Step 3: Run the production build again**

Run: `npm run build`

Expected: PASS

- [ ] **Step 4: Manual visual smoke test the main pages**

Run: `npm run dev`

Manual checklist:
1. Home page cards and header look readable on light background.
2. Project detail page sidebars, canvas, chat tab, and monitor are readable.
3. Gate modal buttons and badges have sufficient contrast.
4. Docs page accordion remains legible.

Expected: no low-contrast dark-theme leftovers.

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css src/app/layout.tsx src/app/page.tsx src/components/common/header.tsx src/app/docs/page.tsx src/components/docs/faq-accordion.tsx src/app/project/[id]/page.tsx src/components/workflow/phase-sidebar.tsx src/components/workflow/agent-panel.tsx src/components/workflow/canvas.tsx src/components/workflow/nodes/phase-node.tsx src/components/workflow/nodes/gate-node.tsx

git commit -m "feat: switch the workflow UI to the light theme"
```

---

### Task 9: Full verification and cleanup

**Files:**
- Verify only; no planned file creation.

- [ ] **Step 1: Run the focused regression suite**

Run: `npx vitest run tests/lib/db/repositories/gate.test.ts tests/lib/db/repositories/message.test.ts tests/lib/db/repositories/workflow-run.test.ts tests/lib/db/repositories/agent.test.ts tests/orchestrator/gate-evaluator.test.ts tests/orchestrator/brainstorm-chat.test.ts tests/orchestrator/human-loop.test.ts tests/orchestrator/runner-human-loop.test.ts`

Expected: PASS

- [ ] **Step 2: Run the full test suite**

Run: `npm test`

Expected: PASS

- [ ] **Step 3: Run the production build**

Run: `npm run build`

Expected: PASS

- [ ] **Step 4: Manual end-to-end smoke**

Run: `npm run dev`

Manual checklist:
1. Start workflow → pauses in brainstorming chat.
2. Generate spec → gate modal opens.
3. Reject gate → workflow stays in the same phase and records rejection reason.
4. Approve gate → workflow advances to next phase.
5. Artifacts tab shows the generated spec.
6. Monitor tab continues receiving events while paused.

- [ ] **Step 5: Final commit**

```bash
git add src/app src/components src/hooks src/lib tests drizzle

git commit -m "feat: add interactive human-in-the-loop workflow controls"
```
