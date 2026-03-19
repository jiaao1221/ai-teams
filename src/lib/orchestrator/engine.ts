import { EventEmitter } from "events";
import { WorkflowPhase, WorkflowStatus, PHASE_ORDER } from "./types";

export class WorkflowEngine extends EventEmitter {
  private phase: WorkflowPhase = "brainstorming";
  private status: WorkflowStatus = "idle";

  constructor(private workflowId: string) {
    super();
  }

  getWorkflowId(): string { return this.workflowId; }
  getCurrentPhase(): WorkflowPhase { return this.phase; }
  getStatus(): WorkflowStatus { return this.status; }

  start() {
    this.status = "running";
    this.emit("status_changed", this.status);
    this.emit("phase_changed", this.phase);
  }

  pause() {
    if (this.status === "running") {
      this.status = "paused";
      this.emit("status_changed", this.status);
    }
  }

  resume() {
    if (this.status === "paused") {
      this.status = "running";
      this.emit("status_changed", this.status);
    }
  }

  passGate(fromPhase: WorkflowPhase) {
    if (this.phase !== fromPhase) return;
    const idx = PHASE_ORDER.indexOf(fromPhase);
    if (idx < PHASE_ORDER.length - 1) {
      this.phase = PHASE_ORDER[idx + 1];
      this.emit("gate_passed", fromPhase, this.phase);
      this.emit("phase_changed", this.phase);
    }
  }

  complete() {
    this.status = "completed";
    this.emit("status_changed", this.status);
    this.emit("completed");
  }

  fail(reason: string) {
    this.status = "failed";
    this.emit("status_changed", this.status);
    this.emit("failed", reason);
  }
}
