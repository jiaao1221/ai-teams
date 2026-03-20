import { DB } from "../db/index";
import { WorkflowEngine } from "./engine";
import { TaskScheduler, SchedulableTask } from "./scheduler";
import { GateChecker, GateCondition } from "./gates";
import { PHASE_ORDER, PHASE_TRANSITIONS, WorkflowPhase } from "./types";
import { TaskRepository } from "../db/repositories/task";
import { ArtifactRepository } from "../db/repositories/artifact";
import { GateRepository } from "../db/repositories/gate";
import { ProjectRepository } from "../db/repositories/project";
import { WorkflowRunRepository } from "../db/repositories/workflow-run";
import { WorkflowRepository } from "../db/repositories/workflow";
import { AgentRepository } from "../db/repositories/agent";
import { EventRepository } from "../db/repositories/event";
import { readFileSync } from "fs";
import { join } from "path";
import { PhaseGraph } from './phase-graph'
import { RetryTracker } from './retry'
import { SubWorkflowManager } from './sub-workflow'
import type { GateEvalResult } from './gate-evaluator'

export interface GateDecision {
  approved: boolean;
  feedback?: string;
}

/** Minimal interface for the evaluator so it can be injected/mocked in tests */
export interface GateEvaluatorLike {
  evaluate(fromPhase: string, toPhase: string, content: string, projectDesc: string): Promise<GateEvalResult>;
}

const PHASE_ARTIFACT_TYPE: Record<string, "spec" | "plan" | "code" | "test" | "review" | "report"> = {
  discovery: "spec",
  brainstorming: "spec",
  planning: "plan",
  detailed_design: "plan",
  implementing: "code",
  security_audit: "review",
  finishing: "report",
  delivery: "report",
  operations: "report",
  iteration: "spec",
};

const PHASE_TASK_DESCRIPTION: Record<string, string> = {
  discovery: "Conduct market research, competitive analysis, and user persona definition. Output a PRD with Epic/Story/AC structure.",
  brainstorming: "Based on the project description, generate a concise requirements specification. Focus on key features, constraints, and success criteria.",
  planning: "Based on the requirements specification, create architecture design with C4 diagrams, API contracts, data models, and technology selection.",
  detailed_design: "Create HLD/LLD documents, split requirements into SR/AR tasks with dependency DAG, and assign to engineers.",
  implementing: "Execute TDD cycle for assigned SR/AR: write failing test, implement minimal code, verify pass, commit.",
  security_audit: "Run SAST, SCA, and secret scanning on all services. Generate security report with remediation recommendations.",
  finishing: "Execute integration tests, E2E tests, performance tests, and visual regression tests. Generate test report with coverage.",
  delivery: "Build Docker images, deploy to staging, run smoke tests, then deploy to production with blue-green/canary strategy.",
  operations: "Configure monitoring dashboards, alerting rules, and log aggregation. Monitor SLOs and respond to incidents.",
  iteration: "Collect operational data and user feedback, update requirements backlog, plan next version scope.",
};

export class WorkflowRunner {
  private taskRepo: TaskRepository;
  private artifactRepo: ArtifactRepository;
  private gateRepo: GateRepository;
  private projectRepo: ProjectRepository;
  private runRepo: WorkflowRunRepository;
  private workflowRepo: WorkflowRepository;
  private agentRepo: AgentRepository;
  private eventRepo: EventRepository;
  private retryTracker: RetryTracker;
  private subWorkflows: SubWorkflowManager | null = null;
  private evaluator: GateEvaluatorLike | null = null;

  constructor(
    private db: DB,
    private engine: WorkflowEngine,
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
    this.eventRepo = new EventRepository(db);
    this.retryTracker = new RetryTracker();
  }

  /** Inject a gate evaluator (useful for testing) */
  setEvaluator(evaluator: GateEvaluatorLike): void {
    this.evaluator = evaluator;
  }

  // ---------------------------------------------------------------------------
  // Human-in-the-loop: start / resume entrypoints
  // ---------------------------------------------------------------------------

  /**
   * Begin a new workflow run. Creates gate records, then immediately pauses
   * at the brainstorming phase so the user can interact via chat.
   * Returns without blocking.
   */
  async start(runId: string): Promise<void> {
    this.ensureGateRecords(runId);
    this.workflowRepo.updateStatus(this.workflowId, "paused");
    this.runRepo.updateStatus(runId, "paused");
    this.emitEvent(runId, "brainstorm_chat_started", "Workflow paused for brainstorming chat");
  }

  /**
   * Resume after the user finishes brainstorming. Stores the spec artifact,
   * runs gate evaluation, and either:
   * - auto-passes  (passed=true)            → marks gate passed, sets status running
   * - waits human  (allApplicableFailed=false, passed=false) → gate waiting_human, stays paused
   * - auto-rejects (allApplicableFailed=true) → gate stays pending, stays paused, emits feedback
   */
  async resumeAfterBrainstorming(runId: string, specContent: string): Promise<void> {
    // Store the brainstorming artifact
    const brainstormAgent = this.agentRepo.findOrCreateBrainstormAgent({ model: "default" });
    this.artifactRepo.create({
      projectId: this.projectId,
      type: "spec",
      name: "brainstorming-output",
      content: specContent,
      producedBy: brainstormAgent.id,
    });

    // Find the brainstorming→planning gate
    const gates = this.gateRepo.findByWorkflow(this.workflowId);
    const bsGate = gates.find(g => g.fromPhase === "brainstorming");
    if (!bsGate) return;

    // Run gate evaluation
    await this.handleGateAndContinue(runId, bsGate, specContent);
  }

  /**
   * Resume after a human makes a gate decision (approve / reject).
   * - approved  → mark gate passed, advance to next phase, set status running
   * - rejected  → record feedback, reset gate to pending, stay paused for retry
   */
  async resumeAfterGateDecision(runId: string, gateId: string, decision: GateDecision): Promise<void> {
    const gate = this.gateRepo.findById(gateId);
    if (!gate) throw new Error(`Gate ${gateId} not found`);

    if (decision.approved) {
      this.gateRepo.updateHumanDecision(gateId, "approved");
      this.gateRepo.updateStatus(gateId, "passed");
      this.workflowRepo.updateStatus(this.workflowId, "running");
      this.runRepo.updateStatus(runId, "running");
      this.engine.passGate(gate.fromPhase as WorkflowPhase);
      this.projectRepo.update(this.projectId, { phase: gate.toPhase as WorkflowPhase });
      this.emitEvent(runId, "gate_approved", `Gate ${gateId} approved by human`);
    } else {
      this.gateRepo.updateHumanDecision(gateId, "rejected", decision.feedback);
      this.gateRepo.updateStatus(gateId, "pending");
      this.workflowRepo.updateStatus(this.workflowId, "paused");
      this.runRepo.updateStatus(runId, "paused");
      this.emitEvent(runId, "gate_rejected_retry", `Gate ${gateId} rejected: ${decision.feedback || "no feedback"}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Private helpers for start/resume
  // ---------------------------------------------------------------------------

  private async handleGateAndContinue(
    runId: string,
    gate: { id: string; fromPhase: string; toPhase: string },
    content: string,
  ): Promise<void> {
    if (!this.evaluator) {
      // No evaluator configured — auto-pass
      this.gateRepo.updateStatus(gate.id, "passed");
      this.workflowRepo.updateStatus(this.workflowId, "running");
      this.runRepo.updateStatus(runId, "running");
      return;
    }

    const project = this.projectRepo.findById(this.projectId);
    const projectDesc = project?.description || project?.name || "";
    const evalResult = await this.evaluator.evaluate(gate.fromPhase, gate.toPhase, content, projectDesc);

    // Persist eval result on the gate
    this.gateRepo.updateEvalResult(gate.id, evalResult);

    if (evalResult.passed) {
      // Auto-pass
      this.gateRepo.updateStatus(gate.id, "passed");
      this.workflowRepo.updateStatus(this.workflowId, "running");
      this.runRepo.updateStatus(runId, "running");
      this.engine.passGate(gate.fromPhase as WorkflowPhase);
      this.projectRepo.update(this.projectId, { phase: gate.toPhase as WorkflowPhase });
      this.emitEvent(runId, "gate_passed", `Gate from ${gate.fromPhase} auto-passed`);
    } else if (evalResult.allApplicableFailed) {
      // Auto-reject — stay paused, gate stays pending
      this.workflowRepo.updateStatus(this.workflowId, "paused");
      this.runRepo.updateStatus(runId, "paused");
      this.emitEvent(runId, "gate_auto_rejected", `Gate auto-rejected: ${evalResult.feedback}`);
    } else {
      // Needs human review
      this.gateRepo.updateStatus(gate.id, "waiting_human");
      this.workflowRepo.updateStatus(this.workflowId, "paused");
      this.runRepo.updateStatus(runId, "paused");
      this.emitEvent(runId, "gate_waiting_human", `Gate from ${gate.fromPhase} waiting for human review`);
    }
  }

  private emitEvent(runId: string, type: string, message: string) {
    this.eventRepo.append({
      workflowId: this.workflowId,
      runId,
      type,
      payload: { message },
    });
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
      this.emitEvent(runId, "workflow_started", "工作流开始运行");

      let previousArtifactContent = "";
      const project = this.projectRepo.findById(this.projectId);
      const projectDescription = project?.description || project?.name || "Software project";

      const PHASE_LABELS: Record<string, string> = {
        brainstorming: "头脑风暴", planning: "规划", implementing: "开发", finishing: "收尾",
      };

      for (const phase of PHASE_ORDER) {
        const phaseLabel = PHASE_LABELS[phase] || phase;
        this.emitEvent(runId, "phase_started", `阶段「${phaseLabel}」开始`);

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

          this.emitEvent(runId, "task_running", `正在执行「${phaseLabel}」任务...`);
          const result = await this.executeTask(phaseTask.id, runId, phase, context);
          previousArtifactContent = result;

          this.taskRepo.updateStatus(phaseTask.id, "completed");
          scheduler.markStatus(phaseTask.id, "completed");

          const artifactType = PHASE_ARTIFACT_TYPE[phase];
          this.artifactRepo.create({
            projectId: this.projectId,
            type: artifactType,
            name: `${phase}-output`,
            content: result,
            producedBy: phaseTask.id,
          });
          this.emitEvent(runId, "artifact_created", `「${phaseLabel}」产出物已生成`);
        }

        if (phase !== "finishing") {
          this.evaluateGateAndAdvance(phase);
          this.emitEvent(runId, "gate_passed", `「${phaseLabel}」门禁已通过`);
        }

        this.emitEvent(runId, "phase_completed", `阶段「${phaseLabel}」完成`);
      }

      this.engine.complete();
      this.projectRepo.update(this.projectId, { phase: "finishing" });
      this.workflowRepo.updateStatus(this.workflowId, "completed");
      this.runRepo.complete(runId, "completed");
      this.emitEvent(runId, "workflow_completed", "工作流运行完成");
    } catch (err) {
      this.engine.fail(String(err));
      this.workflowRepo.updateStatus(this.workflowId, "failed");
      this.runRepo.complete(runId, "failed");
      this.emitEvent(runId, "workflow_failed", `工作流失败: ${String(err)}`);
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

  private async executeTask(taskId: string, _runId: string, phase: string, context: string): Promise<string> {
    const agent = this.agentRepo.findAll().find(a => a.status === "idle");
    if (!agent) throw new Error("No idle agent available");

    this.taskRepo.updateStatus(taskId, "running");
    this.agentRepo.updateStatus(agent.id, "running");

    try {
      // Load API key from process.env or .env.local
      let apiKey = process.env.ANTHROPIC_API_KEY;
      let baseUrl = process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com";
      if (!apiKey) {
        try {
          const envContent = readFileSync(join(process.cwd(), ".env.local"), "utf-8");
          for (const line of envContent.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith("#")) continue;
            const eqIdx = trimmed.indexOf("=");
            if (eqIdx === -1) continue;
            const key = trimmed.slice(0, eqIdx).trim();
            const value = trimmed.slice(eqIdx + 1).trim();
            if (key === "ANTHROPIC_API_KEY" && value) apiKey = value;
            if (key === "ANTHROPIC_BASE_URL" && value) baseUrl = value;
          }
        } catch {}
      }
      if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

      const llmConfig = (agent.llmConfig as { model: string; temperature: number; maxTokens: number }) || {
        model: "claude-sonnet-4-6", temperature: 0.7, maxTokens: 4096,
      };
      const taskDescription = PHASE_TASK_DESCRIPTION[phase];
      const systemPrompt = agent.systemPrompt || "You are a helpful AI assistant. Keep responses concise.";
      const userContent = context
        ? `Context from previous phase:\n${context}\n\nTask: ${taskDescription}`
        : taskDescription;

      // Use fetch directly to avoid any module-level async issues
      const res = await fetch(`${baseUrl}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: llmConfig.model || "claude-sonnet-4-6",
          max_tokens: llmConfig.maxTokens || 4096,
          temperature: llmConfig.temperature ?? 0.7,
          system: systemPrompt,
          messages: [{ role: "user", content: userContent }],
        }),
      });

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`LLM API error ${res.status}: ${errBody}`);
      }

      const data = await res.json() as { content: Array<{ type: string; text?: string }> };
      const content = data.content
        .filter((b: { type: string }) => b.type === "text")
        .map((b: { text?: string }) => b.text || "")
        .join("");

      this.agentRepo.updateStatus(agent.id, "idle");
      return content;
    } catch (err) {
      this.agentRepo.updateStatus(agent.id, "idle");
      throw err;
    }
  }

  private ensureGateRecords(_runId: string): void {
    const existing = this.gateRepo.findByWorkflow(this.workflowId);
    if (existing.length > 0) return; // already created

    for (const transition of PHASE_TRANSITIONS) {
      this.gateRepo.create({
        workflowId: this.workflowId,
        name: transition.gateId,
        type: "hybrid",
        fromPhase: transition.from,
        toPhase: transition.to,
        conditions: [],
      });
    }
  }

  private evaluateGateAndAdvance(currentPhase: WorkflowPhase): void {
    const gates = this.gateRepo.findByWorkflow(this.workflowId);
    const gate = gates.find(g => g.fromPhase === currentPhase);
    if (!gate) {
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
