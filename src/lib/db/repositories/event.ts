import { eq, and, gt } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { workflowEvents } from "../schema";

interface AppendEventInput {
  workflowId: string;
  runId: string | null;
  type: string;
  payload: Record<string, unknown>;
}

export class EventRepository {
  constructor(private db: DB) {}

  append(input: AppendEventInput) {
    const id = uuid();
    this.db.insert(workflowEvents).values({
      id,
      workflowId: input.workflowId,
      runId: input.runId,
      type: input.type,
      payload: input.payload,
      timestamp: new Date().toISOString(),
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(workflowEvents).where(eq(workflowEvents.id, id)).get();
  }

  findByRun(runId: string) {
    return this.db.select().from(workflowEvents).where(eq(workflowEvents.runId, runId)).all();
  }

  findByWorkflow(workflowId: string) {
    return this.db.select().from(workflowEvents).where(eq(workflowEvents.workflowId, workflowId)).all();
  }

  findByRunAfter(runId: string, afterId: string) {
    const afterEvent = this.findById(afterId);
    if (!afterEvent) return this.findByRun(runId);
    return this.db
      .select()
      .from(workflowEvents)
      .where(
        and(
          eq(workflowEvents.runId, runId),
          gt(workflowEvents.timestamp, afterEvent.timestamp)
        )
      )
      .all();
  }

  findByWorkflowAfter(workflowId: string, afterId: string) {
    const afterEvent = this.findById(afterId);
    if (!afterEvent) return this.findByWorkflow(workflowId);
    return this.db
      .select()
      .from(workflowEvents)
      .where(
        and(
          eq(workflowEvents.workflowId, workflowId),
          gt(workflowEvents.timestamp, afterEvent.timestamp)
        )
      )
      .all();
  }

  deleteByWorkflow(workflowId: string) {
    this.db.delete(workflowEvents).where(eq(workflowEvents.workflowId, workflowId)).run();
  }
}
