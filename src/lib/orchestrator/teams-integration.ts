import { TeamsOrchestrator } from "@/lib/teams";
import { ParallelDevTaskRepository } from "@/lib/db/repositories/parallel-dev-task";
import { EventRepository } from "@/lib/db/repositories/event";
import { DB } from "@/lib/db";
import type { DevTask, AgentConfig, AgentState } from "@/lib/teams/types";
import type { TaskPlan, PlannedTask } from "./planner";

export interface TeamsIntegrationOptions {
  projectId: string;
  workflowId: string;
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
      this.taskRepo.create({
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
   * 获取所有 Agents
   */
  getAgents(): AgentState[] {
    return this.orchestrator.getAgents();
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

  private emitEvent(type: string, message: string, extra: Record<string, unknown> = {}): void {
    this.eventRepo.append({
      workflowId: this.options.workflowId,
      runId: this.options.workflowRunId,
      type,
      payload: { message, ...extra },
    });
  }
}
