import { eq, sql } from "drizzle-orm";
import { DB } from "../index";
import { parallelDevTasks } from "../schema";

export interface CreateParallelDevTaskInput {
  projectId: string;
  workflowRunId: string;
  taskId: string;
  title: string;
  description?: string;
  targetFiles?: string[];
  dependencies?: string[];
  requiredCapabilities?: string[];
  complexity?: "S" | "M" | "L" | "XL";
  maxRetries?: number;
}

export class ParallelDevTaskRepository {
  constructor(private db: DB) {}

  create(input: CreateParallelDevTaskInput) {
    const id = `pdt-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const now = new Date().toISOString();

    this.db.insert(parallelDevTasks).values({
      id,
      projectId: input.projectId,
      workflowRunId: input.workflowRunId,
      taskId: input.taskId,
      title: input.title,
      description: input.description ?? "",
      targetFiles: JSON.stringify(input.targetFiles ?? []),
      dependencies: JSON.stringify(input.dependencies ?? []),
      requiredCapabilities: JSON.stringify(input.requiredCapabilities ?? []),
      complexity: input.complexity ?? "M",
      maxRetries: input.maxRetries ?? 2,
      createdAt: now,
    }).run();

    return this.findById(id)!;
  }

  findById(id: string) {
    const row = this.db.select().from(parallelDevTasks).where(eq(parallelDevTasks.id, id)).get();
    if (!row) return undefined;
    return this.parseRow(row);
  }

  findByWorkflowRun(runId: string) {
    const rows = this.db.select().from(parallelDevTasks).where(eq(parallelDevTasks.workflowRunId, runId)).all();
    return rows.map(row => this.parseRow(row));
  }

  findByProject(projectId: string) {
    const rows = this.db.select().from(parallelDevTasks).where(eq(parallelDevTasks.projectId, projectId)).all();
    return rows.map(row => this.parseRow(row));
  }

  updateStatus(id: string, status: string, extra: Partial<Record<string, unknown>> = {}) {
    const setValues: Record<string, unknown> = { status, ...extra };

    // Handle JSON fields
    if (extra.reviewResult !== undefined) {
      setValues.reviewResult = JSON.stringify(extra.reviewResult);
    }

    this.db.update(parallelDevTasks)
      .set(setValues)
      .where(eq(parallelDevTasks.id, id))
      .run();

    return this.findById(id);
  }

  markRunning(id: string, agentId: string, worktreePath: string) {
    const now = new Date().toISOString();

    this.db.update(parallelDevTasks)
      .set({
        status: "running",
        assignedAgentId: agentId,
        worktreePath,
        startedAt: now,
        attempts: sql`${parallelDevTasks.attempts} + 1`,
      })
      .where(eq(parallelDevTasks.id, id))
      .run();

    return this.findById(id);
  }

  markCompleted(id: string, reviewResult?: unknown) {
    const now = new Date().toISOString();

    this.db.update(parallelDevTasks)
      .set({
        status: "completed",
        completedAt: now,
        reviewResult: reviewResult ? JSON.stringify(reviewResult) : undefined,
      })
      .where(eq(parallelDevTasks.id, id))
      .run();

    return this.findById(id);
  }

  markFailed(id: string, errorMessage: string) {
    this.db.update(parallelDevTasks)
      .set({
        status: "failed",
        errorMessage,
      })
      .where(eq(parallelDevTasks.id, id))
      .run();

    return this.findById(id);
  }

  deleteByWorkflowRun(runId: string) {
    this.db.delete(parallelDevTasks).where(eq(parallelDevTasks.workflowRunId, runId)).run();
  }

  private parseRow(row: typeof parallelDevTasks.$inferSelect) {
    return {
      ...row,
      targetFiles: JSON.parse(row.targetFiles as string) as string[],
      dependencies: JSON.parse(row.dependencies as string) as string[],
      requiredCapabilities: JSON.parse(row.requiredCapabilities as string) as string[],
      reviewResult: row.reviewResult ? JSON.parse(row.reviewResult as string) as unknown : undefined,
    };
  }
}
