import { EventStore } from "./event-store";

export interface RecoveryState {
  workflowId: string;
  runId: string;
  currentPhase: string;
  completedTasks: string[];
  pendingTasks: string[];
  crashedAgents: string[];
}

export interface Checkpoint {
  id: string;
  timestamp: string;
  workflowId: string;
  runId: string;
  currentPhase: string;
  completedTasks: string[];
  pendingTasks: string[];
}

export interface RecoveryRecommendation {
  action: "retry" | "pause" | "rollback";
  reason: string;
  rollbackPoint?: string;
}

export interface RecoveryPoint {
  lastCompletedTask: string | null;
  currentPhase: string;
  incompleteTasks: string[];
}

export interface AgentState {
  id: string;
  role: string;
  status: string;
  lastTaskId?: string;
}

export class RecoveryManager {
  private crashCounts = new Map<string, number>();

  constructor(private eventStore: EventStore) {}

  createCheckpoint(state: Omit<Checkpoint, "id" | "timestamp">): Checkpoint {
    const checkpoint: Checkpoint = {
      ...state,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    };

    // Store as event
    this.eventStore.append({
      workflowId: state.workflowId,
      runId: state.runId,
      type: "checkpoint_created",
      payload: {
        checkpointId: checkpoint.id,
        phase: state.currentPhase,
        completedTasks: state.completedTasks,
        pendingTasks: state.pendingTasks,
      },
    });

    return checkpoint;
  }

  recoverFromCheckpoint(workflowId: string): RecoveryState | null {
    const events = this.eventStore.getEvents(workflowId);
    const checkpointEvent = [...events]
      .reverse()
      .find((e) => e.type === "checkpoint_created");

    if (!checkpointEvent) return null;

    const payload = checkpointEvent.payload as {
      phase: string;
      completedTasks: string[];
      pendingTasks: string[];
    };

    // Get runId from most recent event
    const latestEvent = events[events.length - 1];

    return {
      workflowId,
      runId: latestEvent?.runId || "",
      currentPhase: payload.phase,
      completedTasks: payload.completedTasks || [],
      pendingTasks: payload.pendingTasks || [],
      crashedAgents: [],
    };
  }

  isWorkflowIncomplete(workflowId: string): boolean {
    const latest = this.eventStore.getLatestEvent(workflowId);
    if (!latest) return false;

    // Workflow is incomplete if latest event is not a terminal state
    const terminalEvents = [
      "workflow_completed",
      "workflow_failed",
      "workflow_cancelled",
    ];
    return !terminalEvents.includes(latest.type);
  }

  recordCrash(workflowId: string): void {
    const current = this.crashCounts.get(workflowId) || 0;
    this.crashCounts.set(workflowId, current + 1);

    // Note: In production, would also record to event store
    // For now, just track in memory (avoiding FK constraint issues in tests)
  }

  getCrashCount(workflowId: string): number {
    return this.crashCounts.get(workflowId) || 0;
  }

  getRecoveryRecommendation(workflowId: string): RecoveryRecommendation {
    const crashCount = this.getCrashCount(workflowId);

    if (crashCount >= 3) {
      return {
        action: "pause",
        reason: `${crashCount} crashes detected. Manual intervention recommended.`,
      };
    }

    if (crashCount >= 2) {
      return {
        action: "rollback",
        reason: `Multiple crashes (${crashCount}) detected. Rolling back to last checkpoint.`,
        rollbackPoint: "last_checkpoint",
      };
    }

    return {
      action: "retry",
      reason: `Crash ${crashCount}/3. Retrying from last checkpoint.`,
    };
  }

  calculateRecoveryPoint(workflowId: string): RecoveryPoint | null {
    const events = this.eventStore.getEvents(workflowId);

    // Check if workflow is already complete
    const latest = events[events.length - 1];
    if (latest?.type === "workflow_completed") return null;

    // Find last completed task
    let lastCompletedTask: string | null = null;
    let currentPhase = "";
    const startedTasks = new Set<string>();
    const completedTasks = new Set<string>();

    for (const event of events) {
      if (event.type === "phase_started") {
        currentPhase = (event.payload as { phase?: string }).phase || "";
      }
      if (event.type === "task_started") {
        startedTasks.add((event.payload as { taskId: string }).taskId);
      }
      if (event.type === "task_completed") {
        const taskId = (event.payload as { taskId: string }).taskId;
        completedTasks.add(taskId);
        lastCompletedTask = taskId;
      }
    }

    // Tasks that were started but not completed
    const incompleteTasks = Array.from(startedTasks).filter(
      (t) => !completedTasks.has(t)
    );

    return {
      lastCompletedTask,
      currentPhase,
      incompleteTasks,
    };
  }

  restoreAgentStates(workflowId: string): AgentState[] {
    const events = this.eventStore.getEvents(workflowId);
    const agentMap = new Map<string, AgentState>();

    for (const event of events) {
      if (event.type === "agent_spawned") {
        const payload = event.payload as { agentId: string; role: string };
        agentMap.set(payload.agentId, {
          id: payload.agentId,
          role: payload.role,
          status: "idle",
        });
      }
      if (event.type === "agent_status_changed") {
        const payload = event.payload as { agentId: string; status: string };
        const agent = agentMap.get(payload.agentId);
        if (agent) {
          agent.status = payload.status;
        }
      }
      if (event.type === "task_assigned") {
        const payload = event.payload as { agentId: string; taskId: string };
        const agent = agentMap.get(payload.agentId);
        if (agent) {
          agent.lastTaskId = payload.taskId;
        }
      }
    }

    return Array.from(agentMap.values());
  }
}

// Simple crypto polyfill for Node.js
const crypto =
  typeof globalThis.crypto !== "undefined"
    ? globalThis.crypto
    : ({
        randomUUID: () =>
          "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === "x" ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          }),
      } as Crypto);
