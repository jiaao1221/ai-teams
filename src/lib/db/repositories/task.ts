import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { tasks } from "../schema";

interface CreateTaskInput {
  workflowId: string;
  title: string;
  description: string;
  agentId?: string;
  dependsOn?: string[];
  steps?: unknown[];
}

export class TaskRepository {
  constructor(private db: DB) {}

  create(input: CreateTaskInput) {
    const id = uuid();
    this.db.insert(tasks).values({
      id,
      workflowId: input.workflowId,
      title: input.title,
      description: input.description,
      agentId: input.agentId || null,
      dependsOn: input.dependsOn || [],
      steps: input.steps || [],
      status: "pending",
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(tasks).where(eq(tasks.id, id)).get();
  }

  findByWorkflow(workflowId: string) {
    return this.db.select().from(tasks).where(eq(tasks.workflowId, workflowId)).all();
  }

  findReady(workflowId: string) {
    const all = this.findByWorkflow(workflowId);
    const completedIds = new Set(all.filter(t => t.status === "completed").map(t => t.id));
    return all.filter(t => {
      if (t.status !== "pending") return false;
      const deps = (t.dependsOn as string[]) || [];
      return deps.every(d => completedIds.has(d));
    });
  }

  updateStatus(id: string, status: "pending" | "running" | "completed" | "failed" | "reviewing") {
    this.db.update(tasks).set({ status }).where(eq(tasks.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(tasks).where(eq(tasks.id, id)).run();
  }

  deleteByWorkflow(workflowId: string) {
    this.db.delete(tasks).where(eq(tasks.workflowId, workflowId)).run();
  }
}
