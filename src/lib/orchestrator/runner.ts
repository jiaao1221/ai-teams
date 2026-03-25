import { DB } from "../db/index";
import { WorkflowEngine } from "./engine";
import { GateCondition } from "./gates";
import { PHASE_ORDER, PHASE_TRANSITIONS, WorkflowPhase } from "./types";
import { TaskRepository } from "../db/repositories/task";
import { ArtifactRepository } from "../db/repositories/artifact";
import { GateRepository } from "../db/repositories/gate";
import { ProjectRepository } from "../db/repositories/project";
import { WorkflowRunRepository } from "../db/repositories/workflow-run";
import { WorkflowRepository } from "../db/repositories/workflow";
import { AgentRepository } from "../db/repositories/agent";
import { EventRepository } from "../db/repositories/event";
import { createAnthropicProvider, getAnthropicApiKey } from "../llm/anthropic";
import { ChatMessage, ToolCall } from "../llm/types";
import { FileWriteTool, FileReadTool, ShellTool } from "../agents/tools";
import { AgentTool } from "../agents/tools/index";
import { join } from "path";
import { glob } from "glob";
import { readFile } from "fs/promises";
// import { PhaseGraph } from "./phase-graph";
import { RetryTracker } from "./retry";
import { SubWorkflowManager } from "./sub-workflow";
import { Planner, TaskPlan, PlannedTask } from "./planner";
import { TddRunner, TddTask, TddResult } from "./tdd-runner";
import type { GateEvalResult } from "./gate-evaluator";
import type { SubmissionCoordinator } from "../gates/submission-coordinator";

export interface GateDecision {
  approved: boolean;
  feedback?: string;
}

export interface GateEvaluatorLike {
  evaluate(fromPhase: string, toPhase: string, content: string, projectDesc: string): Promise<GateEvalResult>;
}

const PHASE_ARTIFACT_TYPE: Record<string, "spec" | "plan" | "code" | "test" | "review" | "report" | "ui_design"> = {
  brainstorming: "spec",
  ui_design: "ui_design",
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
  brainstorming: "Based on the project description, generate a concise requirements specification. Focus on key features, constraints, and success criteria.",
  ui_design: "Based on the requirements specification, generate a high-fidelity UI prototype as a complete, self-contained HTML file with inline CSS. Include responsive layout, component hierarchy, color scheme, typography, and interactive states. Cover all key screens described in the requirements. The output MUST be a valid HTML document.",
  planning: `Based on the requirements specification, create a comprehensive architecture design document following the ARCHITECTURE_DOC_TEMPLATE structure.

Your output must include:
1. Technology Selection Report with ADRs (Architecture Decision Records) - compare at least 2 alternatives for each major technology choice
2. C4 Architecture Diagrams (L1-L3, L4 for critical components)
3. Data Model Design with ER diagrams and entity definitions
4. API Contracts with OpenAPI specifications
5. Non-functional Requirements implementation plan (performance, security, availability)
6. Risk assessment and mitigation strategies

Reference the template for detailed section requirements.`,
  detailed_design: `Create detailed HLD/LLD documents following the DETAILED_DESIGN_DOC_TEMPLATE structure.

Your output must include:
1. HLD review with confirmed architecture decisions
2. LLD with module definitions, class/interfaces, and data access layer design
3. SR/AR task decomposition with dependency DAG
4. Detailed interface definitions (internal and external)
5. Testing strategy (unit, integration, E2E)
6. Deployment configuration and rollback strategy
7. Schedule with task assignments and risk mitigation

Reference the template for detailed section requirements.`,
  implementing: `Execute the implementation plan using available tools. You MUST use the file_write tool to create code files.

Available tools:
- file_write: Create or overwrite files (parameters: path, content)
- file_read: Read file contents (parameters: path)
- shell: Execute shell commands like npm install, npm test (parameters: command)

For each file in the plan:
1. Use file_write to create the file with complete, working code
2. Use shell to run npm install if dependencies are needed
3. Use shell to run npm test if tests were defined

Create ALL files mentioned in the plan. Every file must be complete and runnable.`,
  security_audit: "Run SAST, SCA, and secret scanning on all services. Generate security report with remediation recommendations.",
  finishing: "Execute integration tests, E2E tests, performance tests, and visual regression tests. Generate test report with coverage.",
  delivery: "Build Docker images, deploy to staging, run smoke tests, then deploy to production with blue-green/canary strategy.",
  operations: "Configure monitoring dashboards, alerting rules, and log aggregation. Monitor SLOs and respond to incidents.",
  iteration: "Collect operational data and user feedback, update requirements backlog, plan next version scope.",
};

const PHASE_LABELS: Record<string, string> = {
  brainstorming: "头脑风暴",
  ui_design: "UI 设计",
  planning: "规划",
  detailed_design: "详细设计",
  implementing: "开发",
  security_audit: "安全审计",
  finishing: "收尾",
  delivery: "交付",
  operations: "运维",
  iteration: "迭代",
};

// Available tools for agent execution
const AGENT_TOOLS: AgentTool[] = [new FileWriteTool(), new FileReadTool(), new ShellTool()];
const MAX_TOOL_ITERATIONS = 50;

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
  private submissionCoordinator: SubmissionCoordinator | null = null;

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

  setEvaluator(evaluator: GateEvaluatorLike): void {
    this.evaluator = evaluator;
  }

  setSubmissionCoordinator(coordinator: SubmissionCoordinator): void {
    this.submissionCoordinator = coordinator;
  }

  /**
   * Handle implementing phase completion - create PR and trigger code submission flow
   */
  async onImplementingCompleted(runId: string, taskId: string): Promise<void> {
    this.emitEvent(runId, "pr_creation_started", "Creating pull request from implementing phase");

    try {
      // Sync code artifacts first
      await this.syncCodeArtifacts(taskId);

      // Create PR if submission coordinator is configured
      if (this.submissionCoordinator) {
        await this.createPRFromImplementing(runId, taskId);
      } else {
        this.emitEvent(runId, "pr_creation_skipped", "No submission coordinator configured");
      }
    } catch (error) {
      this.emitEvent(runId, "pr_creation_failed", `Failed to create PR: ${String(error)}`);
      throw error;
    }
  }

  /**
   * Create PR from implementing phase artifacts
   */
  private async createPRFromImplementing(runId: string, taskId: string): Promise<void> {
    if (!this.submissionCoordinator) return;

    const project = this.projectRepo.findById(this.projectId);
    if (!project) throw new Error(`Project ${this.projectId} not found`);

    const artifacts = this.getCodeArtifacts();
    if (artifacts.length === 0) {
      this.emitEvent(runId, "pr_creation_skipped", "No code artifacts to submit");
      return;
    }

    const title = this.generatePRTitle('implementing');
    const body = this.generatePRBody(artifacts);
    const branch = `ai-implementing-${this.projectId}-${Date.now()}`;

    try {
      const pr = await this.submissionCoordinator.createPR({
        projectId: this.projectId,
        title,
        body,
        branch,
        baseBranch: 'main',
        authorAgentId: taskId,
      });

      // Store PR reference as artifact
      this.storePRReference('implementing', pr);

      this.emitEvent(runId, "pr_created", `Pull request #${pr.prNumber} created`, {
        prId: pr.id,
        prNumber: pr.prNumber,
      });

      // Start monitoring CI status
      await this.monitorCIStatus(pr.id);
    } catch (error) {
      this.emitEvent(runId, "pr_creation_failed", `GitHub API error: ${String(error)}`);
      throw error;
    }
  }

  /**
   * Get code artifacts for PR
   */
  private getCodeArtifacts(): Array<{ path: string; content: string; additions?: number; deletions?: number }> {
    const artifacts = this.artifactRepo.findByProjectAndType(this.projectId, 'code');
    return artifacts.map(a => ({
      path: a.name.replace('code://', ''),
      content: a.content,
      additions: 0,
      deletions: 0,
    }));
  }

  /**
   * Generate PR title
   */
  private generatePRTitle(phase: string): string {
    const project = this.projectRepo.findById(this.projectId);
    const projectName = project?.name || 'Project';
    const phaseLabel = PHASE_LABELS[phase] || phase;
    return `[AI] ${projectName} - ${phaseLabel} Phase`;
  }

  /**
   * Generate PR body with artifact summary
   */
  private generatePRBody(artifacts: Array<{ path: string }>): string {
    const lines = [
      '## AI Generated Implementation',
      '',
      'This PR was automatically generated by the AI workflow system.',
      '',
      '### Files Changed',
      '',
      ...artifacts.map(a => `- \`${a.path}\``),
      '',
      '### Notes',
      '',
      '- Please review carefully before merging',
      '- CI checks must pass before approval',
    ];
    return lines.join('\n');
  }

  /**
   * Store PR reference in artifacts
   */
  private storePRReference(phase: WorkflowPhase, prData: { id: string; prNumber: number }): void {
    const content = JSON.stringify(prData, null, 2);
    this.upsertPhaseArtifact(phase, `pr-${phase}`, content);
  }

  /**
   * Monitor CI status for a PR
   */
  private async monitorCIStatus(prId: string): Promise<void> {
    if (!this.submissionCoordinator) return;
    await this.submissionCoordinator.checkCIStatus(prId);
  }

  /**
   * Handle CI failure - trigger auto-fix
   */
  private async handleCIFailure(prId: string): Promise<void> {
    if (!this.submissionCoordinator) return;

    // Get available fixer agents
    const agents = this.agentRepo.findByRole('fixer');
    const availableAgents = agents.map(a => ({
      id: a.id,
      capabilities: Array.isArray(a.tools) ? a.tools as string[] : ['general'],
    }));

    const result = await this.submissionCoordinator.dispatchFix(prId, availableAgents);

    if (result.escalated) {
      this.emitEvent('system', 'pr_escalated', `PR ${prId} escalated to human: ${result.reason}`);
    }
  }

  /**
   * Handle PR approval
   */
  async onPRApproved(prId: string, reviewer?: string): Promise<void> {
    if (!this.submissionCoordinator) return;

    await this.submissionCoordinator.onApproval(prId, reviewer || 'system', {
      comment: 'Approved via workflow',
    });

    // Update project phase
    this.projectRepo.update(this.projectId, { phase: 'finishing' });
  }

  /**
   * Merge PR and continue workflow
   */
  async mergePRAndContinue(prId: string, prNumber: number): Promise<void> {
    if (!this.submissionCoordinator?.hasGitProvider()) return;

    await this.submissionCoordinator.mergePR(prNumber, {
      method: 'squash',
      commitTitle: `feat: AI implementation for ${this.projectId}`,
    });

    this.emitEvent('system', 'pr_merged', `PR #${prNumber} merged`);
  }

  async start(runId: string): Promise<void> {
    this.ensureGateRecords(runId);
    this.workflowRepo.updateStatus(this.workflowId, "paused");
    this.runRepo.updateStatus(runId, "paused");
    this.emitEvent(runId, "brainstorm_chat_started", "Workflow paused for brainstorming chat");
  }

  async resumeAfterBrainstorming(runId: string, specContent: string): Promise<void> {
    this.ensureBrainstormSpecArtifact(specContent);

    const gates = this.gateRepo.findByWorkflow(this.workflowId);
    const bsGate = gates.find((g) => g.fromPhase === "brainstorming");
    if (!bsGate) return;

    await this.handleGateAndContinue(runId, bsGate, specContent);
  }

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

      const resumeContext = this.getLatestArtifactContentForPhase(gate.fromPhase);
      await this.continueFromPhase(runId, gate.toPhase as WorkflowPhase, resumeContext);
      return;
    }

    this.gateRepo.updateHumanDecision(gateId, "rejected", decision.feedback);
    this.gateRepo.updateStatus(gateId, "pending");
    this.workflowRepo.updateStatus(this.workflowId, "running");
    this.runRepo.updateStatus(runId, "running");
    this.projectRepo.update(this.projectId, { phase: gate.fromPhase as WorkflowPhase });
    this.emitEvent(runId, "gate_rejected_retry", `Gate ${gateId} rejected: ${decision.feedback || "no feedback"}`);

    // Re-run the fromPhase with feedback so the AI can fix the artifact
    const priorContent = this.getLatestArtifactContentBeforePhase(gate.fromPhase as WorkflowPhase);
    const feedbackContext = decision.feedback
      ? `${priorContent}\n\n---\n审核反馈（请根据以下意见修改）:\n${decision.feedback}\n\n之前的产出物存在问题，请重新生成改进后的版本。`
      : priorContent;
    await this.continueFromPhase(runId, gate.fromPhase as WorkflowPhase, feedbackContext);
  }

  private ensureBrainstormSpecArtifact(specContent: string) {
    const latestSpec = this.artifactRepo.findLatestByProjectAndType(this.projectId, "spec");
    if (latestSpec?.content === specContent) {
      return latestSpec;
    }

    const brainstormAgent = this.agentRepo.findOrCreateBrainstormAgent({ model: "default" });
    return this.artifactRepo.create({
      projectId: this.projectId,
      type: "spec",
      name: "brainstorming-output",
      content: specContent,
      producedBy: brainstormAgent.id,
    });
  }

  private async handleGateAndContinue(
    runId: string,
    gate: { id: string; fromPhase: string; toPhase: string },
    content: string,
  ): Promise<void> {
    const HUMAN_REQUIRED_GATES = new Set([
      "brainstorming->ui_design",
      "ui_design->planning",
    ]);
    const gateKey = `${gate.fromPhase}->${gate.toPhase}`;
    const requiresHuman = HUMAN_REQUIRED_GATES.has(gateKey);

    if (!this.evaluator) {
      if (requiresHuman) {
        this.gateRepo.updateStatus(gate.id, "waiting_human");
        this.workflowRepo.updateStatus(this.workflowId, "paused");
        this.runRepo.updateStatus(runId, "paused");
        this.projectRepo.update(this.projectId, { phase: gate.fromPhase as WorkflowPhase });
        this.emitEvent(
          runId,
          "gate_waiting_human",
          `Gate from ${gate.fromPhase} waiting for human review`,
          { gateId: gate.id },
        );
        return;
      }
      this.gateRepo.updateStatus(gate.id, "passed");
      this.workflowRepo.updateStatus(this.workflowId, "running");
      this.runRepo.updateStatus(runId, "running");
      this.engine.passGate(gate.fromPhase as WorkflowPhase);
      this.projectRepo.update(this.projectId, { phase: gate.toPhase as WorkflowPhase });
      this.emitEvent(runId, "gate_passed", `Gate from ${gate.fromPhase} auto-passed`);
      await this.continueFromPhase(runId, gate.toPhase as WorkflowPhase, content);
      return;
    }

    const project = this.projectRepo.findById(this.projectId);
    const projectDesc = project?.description || project?.name || "";
    const evalResult = await this.evaluator.evaluate(gate.fromPhase, gate.toPhase, content, projectDesc);

    this.gateRepo.updateEvalResult(gate.id, evalResult);

    if (evalResult.passed && !requiresHuman) {
      this.gateRepo.updateStatus(gate.id, "passed");
      this.workflowRepo.updateStatus(this.workflowId, "running");
      this.runRepo.updateStatus(runId, "running");
      this.engine.passGate(gate.fromPhase as WorkflowPhase);
      this.projectRepo.update(this.projectId, { phase: gate.toPhase as WorkflowPhase });
      this.emitEvent(runId, "gate_passed", `Gate from ${gate.fromPhase} auto-passed`);
      await this.continueFromPhase(runId, gate.toPhase as WorkflowPhase, content);
    } else if (evalResult.allApplicableFailed && !requiresHuman) {
      this.workflowRepo.updateStatus(this.workflowId, "paused");
      this.runRepo.updateStatus(runId, "paused");
      this.projectRepo.update(this.projectId, { phase: gate.fromPhase as WorkflowPhase });
      this.emitEvent(runId, "gate_auto_rejected", `Gate auto-rejected: ${evalResult.feedback}`);
    } else {
      this.gateRepo.updateStatus(gate.id, "waiting_human");
      this.workflowRepo.updateStatus(this.workflowId, "paused");
      this.runRepo.updateStatus(runId, "paused");
      this.projectRepo.update(this.projectId, { phase: gate.fromPhase as WorkflowPhase });
      this.emitEvent(
        runId,
        "gate_waiting_human",
        `Gate from ${gate.fromPhase} waiting for human review`,
        { gateId: gate.id },
      );
    }
  }

  private async continueFromPhase(
    runId: string,
    startPhase: WorkflowPhase,
    previousArtifactContent = "",
  ): Promise<void> {
    this.ensureDefaultTasks();
    this.initializeEngineAtPhase(startPhase);
    this.workflowRepo.updateStatus(this.workflowId, "running");
    this.runRepo.updateStatus(runId, "running");
    this.projectRepo.update(this.projectId, { phase: startPhase });

    let priorContent = previousArtifactContent || this.getLatestArtifactContentBeforePhase(startPhase);
    const startIndex = PHASE_ORDER.indexOf(startPhase);
    if (startIndex === -1) {
      throw new Error(`Unknown phase ${startPhase}`);
    }

    for (const phase of PHASE_ORDER.slice(startIndex)) {
      const task = this.findTaskForPhase(phase);
      if (!task) {
        this.emitEvent(runId, "phase_skipped", `找不到阶段「${phase}」的任务`, { phase });
        continue;
      }
      if (task.status === "completed") {
        this.emitEvent(runId, "phase_skipped", `阶段「${phase}」已完成，跳过`, { phase });
        priorContent = this.getLatestArtifactContentForPhase(phase) || priorContent;
        continue;
      }

      const phaseLabel = PHASE_LABELS[phase] || phase;
      this.emitEvent(runId, "phase_started", `阶段「${phaseLabel}」开始`, { phase });
      this.projectRepo.update(this.projectId, { phase });

      this.taskRepo.updateStatus(task.id, "running");
      const context = phase === "brainstorming"
        ? this.getProjectDescription()
        : priorContent;

      this.emitEvent(runId, "task_running", `正在执行「${phaseLabel}」任务...`);
      let result: string;
      try {
        result = await this.executeTask(task.id, runId, phase, context);
        priorContent = result;

        this.taskRepo.updateStatus(task.id, "completed");
        this.upsertPhaseArtifact(phase, task.id, result);

        // For implementing phase, sync code files from sandbox to artifacts
        if (phase === "implementing") {
          await this.syncCodeArtifacts(task.id);
          // Trigger code submission flow
          await this.onImplementingCompleted(runId, task.id);
        }

        this.emitEvent(runId, "artifact_created", `「${phaseLabel}」产出物已生成`, { phase, artifactType: PHASE_ARTIFACT_TYPE[phase] });
      } catch (err) {
        this.emitEvent(runId, "task_failed", `「${phaseLabel}」任务执行失败: ${String(err)}`, { phase, error: String(err) });
        throw err;
      }

      if (phase !== PHASE_ORDER[PHASE_ORDER.length - 1]) {
        const shouldContinue = await this.evaluateGateAfterPhase(runId, phase, result);
        if (!shouldContinue) {
          this.emitEvent(runId, "phase_completed", `阶段「${phaseLabel}」完成`);
          return;
        }
      }

      this.emitEvent(runId, "phase_completed", `阶段「${phaseLabel}」完成`);
    }

    this.engine.complete();
    this.projectRepo.update(this.projectId, { phase: "finishing" });
    this.workflowRepo.updateStatus(this.workflowId, "completed");
    this.runRepo.complete(runId, "completed");
    this.emitEvent(runId, "workflow_completed", "工作流运行完成");
  }

  private ensureDefaultTasks() {
    const existing = this.taskRepo.findByWorkflow(this.workflowId);
    if (existing.length > 0) return existing;
    return this.createDefaultTasks();
  }

  private initializeEngineAtPhase(targetPhase: WorkflowPhase) {
    this.engine.start();
    while (this.engine.getCurrentPhase() && this.engine.getCurrentPhase() !== targetPhase) {
      const current = this.engine.getCurrentPhase();
      if (!current) break;
      this.engine.passGate(current);
    }
  }

  private findTaskForPhase(phase: WorkflowPhase) {
    return this.taskRepo.findByWorkflow(this.workflowId).find((task) => task.title.startsWith(`${phase}:`));
  }

  private getProjectDescription() {
    const project = this.projectRepo.findById(this.projectId);
    return project?.description || project?.name || "Software project";
  }

  private getLatestArtifactContentForPhase(phase: string) {
    const artifactType = PHASE_ARTIFACT_TYPE[phase];
    if (!artifactType) return "";

    const artifacts = this.artifactRepo.findByProjectAndType(this.projectId, artifactType);
    const matching = artifacts.filter((artifact) => artifact.name === `${phase}-output` || artifact.name === "Design Specification" || artifact.name === "brainstorming-output");
    const latest = matching.at(-1) || artifacts.at(-1);
    return latest?.content || "";
  }

  private getLatestArtifactContentBeforePhase(phase: WorkflowPhase) {
    const index = PHASE_ORDER.indexOf(phase);
    if (index <= 0) return "";

    for (let i = index - 1; i >= 0; i -= 1) {
      const content = this.getLatestArtifactContentForPhase(PHASE_ORDER[i]);
      if (content) return content;
    }

    return "";
  }

  private upsertPhaseArtifact(phase: WorkflowPhase, producedBy: string, content: string) {
    const artifactType = PHASE_ARTIFACT_TYPE[phase];
    const existing = this.artifactRepo.findByProjectAndType(this.projectId, artifactType)
      .find((artifact) => artifact.name === `${phase}-output` && artifact.producedBy === producedBy);

    if (existing) {
      this.artifactRepo.updateContent(existing.id, content);
      return existing;
    }

    return this.artifactRepo.create({
      projectId: this.projectId,
      type: artifactType,
      name: `${phase}-output`,
      content,
      producedBy,
    });
  }

  private async syncCodeArtifacts(producedBy: string): Promise<void> {
    try {
      const workDir = this.getWorkDir();
      const files = await glob("**/*", {
        cwd: workDir,
        nodir: true,
        ignore: ["node_modules/**", ".git/**"],
      });

      for (const relativePath of files) {
        const filePath = join(workDir, relativePath);
        const content = await readFile(filePath, "utf-8");

        // Check if artifact already exists
        const existing = this.artifactRepo.findByProjectAndType(this.projectId, "code")
          .find((a) => a.name === relativePath);

        if (existing) {
          // Use chunked update for large files
          this.artifactRepo.updateContentWithChunking(existing.id, content);
        } else {
          // Use chunked storage for large files (automatically handles chunking)
          this.artifactRepo.createWithChunking({
            projectId: this.projectId,
            type: "code",
            name: relativePath,
            content,
            contentRef: filePath,
            producedBy,
          });
        }
      }

      if (files.length > 0) {
        this.emitEvent("", "code_synced", `Synced ${files.length} code files to artifacts`, { count: files.length });
      }
    } catch (err) {
      console.error("[Runner] Failed to sync code artifacts:", err);
    }
  }

  private async evaluateGateAfterPhase(runId: string, phase: WorkflowPhase, artifactContent: string): Promise<boolean> {
    const gate = this.gateRepo.findByWorkflow(this.workflowId).find((item) => item.fromPhase === phase);
    if (!gate) {
      const idx = PHASE_ORDER.indexOf(phase);
      if (idx < PHASE_ORDER.length - 1) {
        this.engine.passGate(phase);
        this.projectRepo.update(this.projectId, { phase: PHASE_ORDER[idx + 1] });
      }
      return true;
    }

    const conditions = (gate.conditions as GateCondition[]) || [];
    const updatedConditions = conditions.map((condition) => {
      if (condition.type === "artifact_exists") {
        return { ...condition, met: true };
      }
      return condition;
    });
    this.gateRepo.updateConditions(gate.id, updatedConditions);

    await this.handleGateAndContinue(runId, gate, artifactContent);
    const workflowStatus = this.workflowRepo.findById(this.workflowId)?.status;
    return workflowStatus === "running";
  }

  private emitEvent(runId: string, type: string, message: string, extraPayload: Record<string, unknown> = {}) {
    this.eventRepo.append({
      workflowId: this.workflowId,
      runId: runId || null,
      type,
      payload: { message, ...extraPayload },
    });
  }

  async run(runId: string): Promise<void> {
    try {
      this.ensureGateRecords(runId);
      this.emitEvent(runId, "workflow_started", "工作流开始运行");
      await this.continueFromPhase(runId, "brainstorming");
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

  private getWorkDir(): string {
    return join(process.cwd(), "data/sandboxes", this.projectId, "workspace");
  }

  private async executeTool(toolCall: ToolCall, workDir: string): Promise<string> {
    const tool = AGENT_TOOLS.find((t) => t.name === toolCall.name);
    if (!tool) {
      return `Error: Tool '${toolCall.name}' not found`;
    }

    try {
      this.emitEvent("", "tool_executing", `Executing tool: ${toolCall.name}`, { tool: toolCall.name });
      const result = await tool.execute(toolCall.arguments, workDir);
      this.emitEvent("", "tool_completed", `Tool completed: ${toolCall.name}`, { tool: toolCall.name });
      return result;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.emitEvent("", "tool_error", `Tool error: ${toolCall.name} - ${error}`, { tool: toolCall.name, error });
      return `Error executing ${toolCall.name}: ${error}`;
    }
  }

  private async executeTask(taskId: string, runId: string, phase: string, context: string): Promise<string> {
    const agent = this.agentRepo.findAll().find((a) => a.status === "idle");
    if (!agent) throw new Error("No idle agent available");

    this.taskRepo.updateStatus(taskId, "running");
    this.agentRepo.updateStatus(agent.id, "running");

    try {
      const apiKey = getAnthropicApiKey();
      if (!apiKey) throw new Error("ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN not set");

      const llmConfig = (agent.llmConfig as { model: string; temperature: number; maxTokens: number }) || {
        model: process.env.ANTHROPIC_MODEL || "kimi-k2.5", temperature: 0.7, maxTokens: 4096,
      };
      const phaseMaxTokens = phase === "ui_design" ? 16000
        : phase === "detailed_design" ? 8192
        : Math.max(llmConfig.maxTokens || 4096, 4096);
      const taskDescription = PHASE_TASK_DESCRIPTION[phase];
      const systemPrompt = agent.systemPrompt || "You are a helpful AI assistant. Keep responses concise.";
      const userContent = context
        ? `Context from previous phase:\n${context}\n\nTask: ${taskDescription}`
        : taskDescription;

      const provider = createAnthropicProvider(apiKey);
      const workDir = this.getWorkDir();

      // For implementing phase, use TDD with structured tasks
      if (phase === "implementing") {
        return await this.executeImplementingPhase(runId, context, provider, llmConfig, phaseMaxTokens, workDir, agent.id);
      }

      // For other phases, use simple chat
      const response = await provider.chat({
        model: llmConfig.model || process.env.ANTHROPIC_MODEL || "kimi-k2.5",
        maxTokens: phaseMaxTokens,
        temperature: llmConfig.temperature ?? 0.7,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      });

      this.agentRepo.updateStatus(agent.id, "idle");
      return response.content;
    } catch (err) {
      this.agentRepo.updateStatus(agent.id, "idle");
      throw err;
    }
  }

  private async executeImplementingPhase(
    runId: string,
    context: string,
    provider: ReturnType<typeof createAnthropicProvider>,
    llmConfig: { model: string; temperature: number; maxTokens: number },
    phaseMaxTokens: number,
    workDir: string,
    agentId: string,
  ): Promise<string> {
    // Parse tasks from planning phase output
    let plan: TaskPlan;
    try {
      plan = Planner.parseTasks(context);
      this.emitEvent(runId, "tasks_parsed", `解析到 ${plan.tasks.length} 个任务`, { taskCount: plan.tasks.length });
    } catch (err) {
      // If parsing fails, fall back to simple tool-based execution
      this.emitEvent(runId, "parse_failed", "无法解析任务计划，使用回退方案", { error: String(err) });
      return this.executeFallbackImplementing(context, provider, llmConfig, phaseMaxTokens, workDir);
    }

    // Validate task granularity
    const validation = Planner.validateTaskGranularity(plan);
    if (!validation.valid) {
      this.emitEvent(runId, "validation_warnings", "任务验证警告", { issues: validation.issues });
    }

    // Build dependency graph
    const graph = Planner.buildDependencyGraph(plan);
    const results: TddResult[] = [];
    const failedTasks: string[] = [];

    // Execute tasks in dependency order
    while (graph.hasMoreTasks()) {
      const readyTasks = graph.getReadyTasks();

      if (readyTasks.length === 0 && graph.hasMoreTasks()) {
        throw new Error("任务依赖图存在循环依赖或无法继续");
      }

      // Get task details
      const tasksToExecute = readyTasks
        .map((taskId) => plan.tasks.find((t) => t.id === taskId))
        .filter((t): t is PlannedTask => t !== undefined);

      // Execute ready tasks (potentially in parallel if independent)
      const taskPromises = tasksToExecute.map(async (task) => {
        this.emitEvent(runId, "task_started", `开始 TDD 任务: ${task.name}`, { taskId: task.id, taskName: task.name });

        // Create TDD runner for this task
        const tddRunner = new TddRunner(
          async (messages, tools) => {
            const response = await provider.chat({
              model: llmConfig.model || process.env.ANTHROPIC_MODEL || "kimi-k2.5",
              maxTokens: phaseMaxTokens,
              temperature: llmConfig.temperature ?? 0.7,
              messages,
              tools: tools?.map((t) => t.definition),
            });
            return response;
          },
          workDir,
          { maxIterations: 30, requireFailingTestFirst: true },
        );

        // Run TDD cycle for this task
        const tddTask: TddTask = {
          id: task.id,
          name: task.name,
          description: task.description,
          testFile: task.testFile,
          implFile: task.implFile,
        };

        try {
          const result = await tddRunner.runTask(tddTask);
          graph.markCompleted(task.id);

          if (result.success) {
            this.emitEvent(runId, "task_completed", `TDD 任务完成: ${task.name}`, {
              taskId: task.id,
              cycles: result.cycles,
              testFile: result.testFile,
              implFile: result.implFile,
            });
          } else {
            this.emitEvent(runId, "task_failed", `TDD 任务失败: ${task.name}`, {
              taskId: task.id,
              error: result.error,
            });
            failedTasks.push(task.id);
          }

          return result;
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          this.emitEvent(runId, "task_error", `TDD 任务异常: ${task.name}`, { taskId: task.id, error });
          failedTasks.push(task.id);
          graph.markCompleted(task.id);
          return {
            success: false,
            taskId: task.id,
            testFile: task.testFile,
            implFile: task.implFile,
            cycles: 0,
            error,
          } as TddResult;
        }
      });

      const batchResults = await Promise.all(taskPromises);
      results.push(...batchResults);
    }

    this.agentRepo.updateStatus(agentId, "idle");

    // Generate summary report
    const successCount = results.filter((r) => r.success).length;
    const report = this.generateImplementingReport(plan, results, failedTasks);

    if (failedTasks.length > 0) {
      this.emitEvent(runId, "phase_partial_failure", `${failedTasks.length} 个任务失败`, {
        failedTasks,
        successCount,
        totalCount: plan.tasks.length,
      });
    }

    return report;
  }

  private async executeFallbackImplementing(
    context: string,
    provider: ReturnType<typeof createAnthropicProvider>,
    llmConfig: { model: string; temperature: number; maxTokens: number },
    phaseMaxTokens: number,
    workDir: string,
  ): Promise<string> {
    // Fallback to simple tool-based execution without structured TDD
    const messages: ChatMessage[] = [
      { role: "system", content: "You are a helpful AI assistant. Use available tools to create files." },
      { role: "user", content: context },
    ];

    let iteration = 0;
    let finalContent = "";

    while (iteration < MAX_TOOL_ITERATIONS) {
      iteration++;

      const response = await provider.chat({
        model: llmConfig.model || process.env.ANTHROPIC_MODEL || "kimi-k2.5",
        maxTokens: phaseMaxTokens,
        temperature: llmConfig.temperature ?? 0.7,
        messages,
        tools: AGENT_TOOLS.map((t) => t.definition),
      });

      if (!response.toolCalls || response.toolCalls.length === 0) {
        finalContent = response.content;
        break;
      }

      messages.push({ role: "assistant", content: response.content || "" });

      for (const toolCall of response.toolCalls) {
        const toolResult = await this.executeTool(toolCall, workDir);
        messages.push({ role: "tool", content: toolResult, toolCallId: toolCall.id });
      }
    }

    if (iteration >= MAX_TOOL_ITERATIONS) {
      console.warn("[Runner] Max tool iterations reached in fallback");
    }

    return finalContent;
  }

  private generateImplementingReport(plan: TaskPlan, results: TddResult[], failedTasks: string[]): string {
    const successCount = results.filter((r) => r.success).length;
    const reportLines: string[] = [
      "# Implementation Report",
      "",
      `## Summary`,
      `- Total Tasks: ${plan.tasks.length}`,
      `- Successful: ${successCount}`,
      `- Failed: ${failedTasks.length}`,
      "",
      `## Task Details`,
    ];

    for (const task of plan.tasks) {
      const result = results.find((r) => r.taskId === task.id);
      const status = result?.success ? "✅ Success" : "❌ Failed";
      reportLines.push(`### ${task.name} (${status})`);
      reportLines.push(`- Description: ${task.description}`);
      reportLines.push(`- Test File: ${task.testFile}`);
      reportLines.push(`- Implementation File: ${task.implFile}`);
      if (result?.cycles) {
        reportLines.push(`- TDD Cycles: ${result.cycles}`);
      }
      if (result?.error) {
        reportLines.push(`- Error: ${result.error}`);
      }
      reportLines.push("");
    }

    if (failedTasks.length > 0) {
      reportLines.push("## Failed Tasks");
      reportLines.push("The following tasks need manual intervention:");
      for (const taskId of failedTasks) {
        const task = plan.tasks.find((t) => t.id === taskId);
        if (task) {
          reportLines.push(`- ${task.name} (${taskId})`);
        }
      }
      reportLines.push("");
    }

    return reportLines.join("\n");
  }

  /**
   * 检查是否启用并行开发模式
   */
  private isParallelDevEnabled(plan: TaskPlan): boolean {
    const enabled = process.env.ENABLE_PARALLEL_DEV === "true";
    const minTasks = 3; // 最少需要3个任务才启用并行
    return enabled && plan.tasks.length >= minTasks;
  }

  /**
   * 生成并行开发报告
   */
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

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private ensureGateRecords(_runId: string): void {
    const existing = this.gateRepo.findByWorkflow(this.workflowId);
    if (existing.length > 0) return;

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
}
