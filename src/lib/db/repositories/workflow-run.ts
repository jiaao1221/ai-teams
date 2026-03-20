import { eq, desc } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { workflowRuns } from "../schema";

interface CreateRunInput {
  projectId: string;
  workflowId: string;
}

export class WorkflowRunRepository {
  constructor(private db: DB) {}

  create(input: CreateRunInput) {
    const id = uuid();
    this.db.insert(workflowRuns).values({
      id,
      projectId: input.projectId,
      workflowId: input.workflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(workflowRuns).where(eq(workflowRuns.id, id)).get();
  }

  findByProject(projectId: string) {
    return this.db.select().from(workflowRuns).where(eq(workflowRuns.projectId, projectId)).all();
  }

  complete(id: string, status: "completed" | "failed") {
    this.db.update(workflowRuns)
      .set({ status, completedAt: new Date().toISOString() })
      .where(eq(workflowRuns.id, id)).run();
    return this.findById(id)!;
  }

  updateStatus(id: string, status: "running" | "paused" | "completed" | "failed") {
    this.db.update(workflowRuns).set({ status }).where(eq(workflowRuns.id, id)).run();
    return this.findById(id)!;
  }

  findByParent(parentRunId: string) {
    return this.db.select().from(workflowRuns).where(eq(workflowRuns.parentRunId, parentRunId)).all();
  }

  setParent(id: string, parentRunId: string, label: string) {
    this.db.update(workflowRuns).set({ parentRunId, label }).where(eq(workflowRuns.id, id)).run();
    return this.findById(id)!;
  }

  deleteByWorkflow(workflowId: string) {
    this.db.delete(workflowRuns).where(eq(workflowRuns.workflowId, workflowId)).run();
  }

  findLatestByWorkflow(workflowId: string) {
    return this.db.select().from(workflowRuns)
      .where(eq(workflowRuns.workflowId, workflowId))
      .orderBy(desc(workflowRuns.startedAt))
      .get();
  }
}
