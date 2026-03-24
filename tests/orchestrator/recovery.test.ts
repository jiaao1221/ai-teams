import { describe, it, expect, vi, beforeEach } from "vitest";
import { RecoveryManager, RecoveryState } from "@/lib/orchestrator/recovery";
import { EventStore } from "@/lib/orchestrator/event-store";
import { createDb } from "@/lib/db/index";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import { workflows, projects, workflowRuns } from "@/lib/db/schema";
import { v4 as uuid } from "uuid";

describe("RecoveryManager", () => {
  let db: ReturnType<typeof createDb>;
  let eventStore: EventStore;
  let recoveryManager: RecoveryManager;
  let testWorkflowId: string;
  let testRunId: string;

  beforeEach(() => {
    db = createDb(":memory:");
    try {
      const migrationsPath = path.join(process.cwd(), "drizzle");
      migrate(db, { migrationsFolder: migrationsPath });
    } catch {}
    eventStore = new EventStore(db);
    recoveryManager = new RecoveryManager(eventStore);

    // Setup test data
    testWorkflowId = uuid();
    testRunId = uuid();
    const projectId = uuid();

    db.insert(projects).values({
      id: projectId,
      name: "Test",
      description: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).run();

    db.insert(workflows).values({
      id: testWorkflowId,
      projectId,
      status: "running",
    }).run();

    db.insert(workflowRuns).values({
      id: testRunId,
      projectId,
      workflowId: testWorkflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();
  });

  describe("createCheckpoint", () => {
    it("should create checkpoint from current state", () => {
      const checkpoint = recoveryManager.createCheckpoint({
        workflowId: testWorkflowId,
        runId: testRunId,
        currentPhase: "implementing",
        completedTasks: ["task-1", "task-2"],
        pendingTasks: ["task-3"],
      });

      expect(checkpoint.id).toBeDefined();
      expect(checkpoint.timestamp).toBeDefined();
      expect(checkpoint.workflowId).toBe(testWorkflowId);
      expect(checkpoint.completedTasks).toHaveLength(2);
    });
  });

  describe("recoverFromCheckpoint", () => {
    it("should restore state from last checkpoint", () => {
      // Create events to simulate workflow progress
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: { phase: "planning" },
      });

      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "checkpoint_created",
        payload: {
          phase: "implementing",
          completedTasks: ["auth-login", "auth-logout"],
        },
      });

      const state = recoveryManager.recoverFromCheckpoint(testWorkflowId);

      expect(state).not.toBeNull();
      expect(state?.currentPhase).toBe("implementing");
      expect(state?.completedTasks).toContain("auth-login");
    });

    it("should return null if no checkpoint exists", () => {
      const state = recoveryManager.recoverFromCheckpoint("nonexistent");
      expect(state).toBeNull();
    });
  });

  describe("crash detection", () => {
    it("should detect incomplete workflow after crash", () => {
      // Simulate workflow that started but never completed
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: { phase: "implementing" },
      });

      const isIncomplete = recoveryManager.isWorkflowIncomplete(testWorkflowId);

      expect(isIncomplete).toBe(true);
    });

    it("should not flag completed workflow as incomplete", async () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: { phase: "implementing" },
      });
      await new Promise(r => setTimeout(r, 10));
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "workflow_completed",
        payload: {},
      });

      const isIncomplete = recoveryManager.isWorkflowIncomplete(testWorkflowId);

      expect(isIncomplete).toBe(false);
    });
  });

  describe("retry tracking", () => {
    it("should track crash count for workflow", () => {
      // Simulate multiple crashes
      recoveryManager.recordCrash(testWorkflowId);
      recoveryManager.recordCrash(testWorkflowId);

      const crashCount = recoveryManager.getCrashCount(testWorkflowId);
      expect(crashCount).toBe(2);
    });

    it("should recommend pause after 3 crashes", () => {
      recoveryManager.recordCrash(testWorkflowId);
      recoveryManager.recordCrash(testWorkflowId);
      recoveryManager.recordCrash(testWorkflowId);

      const recommendation = recoveryManager.getRecoveryRecommendation(testWorkflowId);

      expect(recommendation.action).toBe("pause");
      expect(recommendation.reason).toContain("3 crashes");
    });

    it("should recommend retry under 3 crashes", () => {
      recoveryManager.recordCrash(testWorkflowId);

      const recommendation = recoveryManager.getRecoveryRecommendation(testWorkflowId);

      expect(recommendation.action).toBe("retry");
    });
  });

  describe("calculateRecoveryPoint", () => {
    it("should find last successful task", () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "phase_started",
        payload: { phase: "implementing" },
      });
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "task_completed",
        payload: { taskId: "task-1" },
      });
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "task_completed",
        payload: { taskId: "task-2" },
      });
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "task_started",
        payload: { taskId: "task-3" },
      });

      const recoveryPoint = recoveryManager.calculateRecoveryPoint(testWorkflowId);

      expect(recoveryPoint?.lastCompletedTask).toBe("task-2");
      expect(recoveryPoint?.currentPhase).toBe("implementing");
    });

    it("should return null for completed workflow", () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "workflow_completed",
        payload: {},
      });

      const recoveryPoint = recoveryManager.calculateRecoveryPoint(testWorkflowId);

      expect(recoveryPoint).toBeNull();
    });
  });

  describe("state restoration", () => {
    it("should restore agent state from events", () => {
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "agent_spawned",
        payload: { agentId: "agent-1", role: "engineer" },
      });
      eventStore.append({
        workflowId: testWorkflowId,
        runId: testRunId,
        type: "agent_status_changed",
        payload: { agentId: "agent-1", status: "running" },
      });

      const agentStates = recoveryManager.restoreAgentStates(testWorkflowId);

      expect(agentStates).toHaveLength(1);
      expect(agentStates[0].id).toBe("agent-1");
      expect(agentStates[0].role).toBe("engineer");
    });
  });
});
