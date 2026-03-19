export type WorkflowPhase = "brainstorming" | "planning" | "implementing" | "finishing";
export type WorkflowStatus = "idle" | "running" | "paused" | "completed" | "failed";
export type TaskStatus = "pending" | "running" | "reviewing" | "completed" | "failed";

export interface PhaseTransition {
  from: WorkflowPhase;
  to: WorkflowPhase;
  gateId: string;
}

export const PHASE_ORDER: WorkflowPhase[] = ["brainstorming", "planning", "implementing", "finishing"];

export const PHASE_TRANSITIONS: PhaseTransition[] = [
  { from: "brainstorming", to: "planning", gateId: "gate:brainstorm-to-plan" },
  { from: "planning", to: "implementing", gateId: "gate:plan-to-implement" },
  { from: "implementing", to: "finishing", gateId: "gate:implement-to-finish" },
];
