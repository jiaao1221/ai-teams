import { describe, it, expect, beforeEach } from "vitest";
import { EventStore, WorkflowEvent } from "@/lib/orchestrator/event-store";
import { createDb } from "@/lib/db/index";
import type { DB } from "@/lib/db/index";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import { workflows, workflowRuns, projects } from "@/lib/db/schema";
import { v4 as uuid } from "uuid";

describe("EventStore", () => {
  let db: DB;
  let eventStore: EventStore;
  let testWorkflowId: string;
  let testRunId: string;

  beforeEach(() => {
    db = createDb(":memory:");
    try {
      const migrationsPath = path.join(process.cwd(), "drizzle");
      migrate(db, { migrationsFolder: migrationsPath });
    } catch {}
    eventStore = new EventStore(db);

    // Create required foreign key records
    testWorkflowId = uuid();
    testRunId = uuid();
    const projectId = uuid();

    db.insert(projects).values({
      id: projectId,
      name: "Test Project",
      description: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).run();

    db.insert(workflows).values({
      id: testWorkflowId,
      projectId: projectId,
      status: "running",
    }).run();

    db.insert(workflowRuns).values({
      id: testRunId,
      projectId: projectId,
      workflowId: testWorkflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();
  });

  describe("append", () => {
    it("should append event to store", () => {
      const event = eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: { phase: "planning" },
      });

      expect(event.id).toBeDefined();
      expect(event.timestamp).toBeDefined();
      expect(event.type).toBe("phase_started");
    });

    it("should generate unique IDs for each event", () => {
      const event1 = eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: {},
      });

      const event2 = eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_completed",
        payload: {},
      });

      expect(event1.id).not.toBe(event2.id);
    });
  });

  describe("getEvents", () => {
    it("should retrieve events by workflowId", () => {
      const otherWorkflowId = uuid();
      db.insert(workflows).values({
        id: otherWorkflowId,
        projectId: db.select().from(projects).get()!.id,
        status: "running",
      }).run();

      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: {},
      });
      eventStore.append({
        workflowId: otherWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: {},
      });

      const events = eventStore.getEvents(testWorkflowId);

      expect(events).toHaveLength(1);
      expect(events[0].workflowId).toBe(testWorkflowId);
    });

    it("should return events in chronological order", () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "event-1",
        payload: {},
      });
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "event-2",
        payload: {},
      });

      const events = eventStore.getEvents(testWorkflowId);
      expect(events).toHaveLength(2);
      expect(events[0].type).toBe("event-1");
      expect(events[1].type).toBe("event-2");
    });

    it("should filter events by type", () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: {},
      });
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "task_started",
        payload: {},
      });

      const events = eventStore.getEvents(testWorkflowId, { type: "phase_started" });

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("phase_started");
    });
  });

  describe("replay", () => {
    it("should replay events to rebuild state", () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: { phase: "brainstorming" },
      });
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_completed",
        payload: { phase: "brainstorming" },
      });

      const replayedEvents: WorkflowEvent[] = [];
      eventStore.replay(testWorkflowId, (event) => {
        replayedEvents.push(event);
      });

      expect(replayedEvents).toHaveLength(2);
      expect(replayedEvents[0].type).toBe("phase_started");
      expect(replayedEvents[1].type).toBe("phase_completed");
    });
  });

  describe("getLatestEvent", () => {
    it("should return the most recent event", async () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: {},
      });
      await new Promise(r => setTimeout(r, 10)); // Ensure different timestamps
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_completed",
        payload: {},
      });

      const latest = eventStore.getLatestEvent(testWorkflowId);

      expect(latest?.type).toBe("phase_completed");
    });

    it("should return null if no events exist", () => {
      const latest = eventStore.getLatestEvent("nonexistent");
      expect(latest).toBeNull();
    });
  });
});
