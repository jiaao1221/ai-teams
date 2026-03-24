import { DB } from "@/lib/db";
import { workflowEvents } from "@/lib/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { v4 as uuid } from "uuid";

export interface WorkflowEvent {
  id: string;
  workflowId: string;
  runId: string | null;
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface EventFilter {
  type?: string;
  runId?: string;
  after?: string;
  before?: string;
}

export class EventStore {
  constructor(private db: DB) {}

  append(event: Omit<WorkflowEvent, "id" | "timestamp">): WorkflowEvent {
    const now = new Date().toISOString();
    const fullEvent: WorkflowEvent = {
      ...event,
      id: uuid(),
      timestamp: now,
    };

    this.db.insert(workflowEvents).values({
      id: fullEvent.id,
      workflowId: fullEvent.workflowId,
      runId: fullEvent.runId,
      type: fullEvent.type,
      payload: JSON.stringify(fullEvent.payload),
      timestamp: fullEvent.timestamp,
    }).run();

    return fullEvent;
  }

  getEvents(workflowId: string, filter?: EventFilter): WorkflowEvent[] {
    const conditions = [eq(workflowEvents.workflowId, workflowId)];

    if (filter?.type) {
      conditions.push(eq(workflowEvents.type, filter.type));
    }

    if (filter?.runId) {
      conditions.push(eq(workflowEvents.runId, filter.runId));
    }

    const results = this.db.select().from(workflowEvents)
      .where(and(...conditions))
      .orderBy(workflowEvents.timestamp)
      .all();

    return results.map((row) => ({
      id: row.id,
      workflowId: row.workflowId,
      runId: row.runId,
      type: row.type,
      payload: row.payload ? JSON.parse(row.payload as string) : {},
      timestamp: row.timestamp,
    }));
  }

  getLatestEvent(workflowId: string): WorkflowEvent | null {
    const result = this.db.select().from(workflowEvents)
      .where(eq(workflowEvents.workflowId, workflowId))
      .orderBy(desc(workflowEvents.timestamp))
      .limit(1)
      .get();

    if (!result) return null;

    return {
      id: result.id,
      workflowId: result.workflowId,
      runId: result.runId,
      type: result.type,
      payload: result.payload ? JSON.parse(result.payload as string) : {},
      timestamp: result.timestamp,
    };
  }

  replay(workflowId: string, callback: (event: WorkflowEvent) => void): void {
    const events = this.getEvents(workflowId);
    for (const event of events) {
      callback(event);
    }
  }
}
