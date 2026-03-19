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

          const artifactType = PHASE_ARTIFACT_TYPE[phase];
          this.artifactRepo.create({
            projectId: this.projectId,
            type: artifactType,
            name: `${phase}-output`,
            content: result,
            producedBy: phaseTask.id,
          });
        }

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

  private async executeTask(taskId: string, _runId: string, phase: string, context: string): Promise<string> {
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
    console.log(`[Runner] Spawning agent ${agent.id} for task ${taskId} phase ${phase}`);
    this.runtime.spawn(agentConfig);

    return new Promise<string>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timeout);
        this.runtime.removeListener("message", handler);
        this.runtime.kill(agent.id);
        this.agentRepo.updateStatus(agent.id, "idle");
      };

      const timeout = setTimeout(() => {
        console.log(`[Runner] Task ${taskId} timed out`);
        cleanup();
        reject(new Error(`Task ${taskId} timed out after 120s`));
      }, 120000);

      const handler = (agentId: string, msg: AgentIPCMessage) => {
        console.log(`[Runner] Message from ${agentId}: ${msg.type}`);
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
