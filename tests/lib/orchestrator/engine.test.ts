import { describe, it, expect } from "vitest";
import { WorkflowEngine } from "@/lib/orchestrator/engine";

describe("WorkflowEngine", () => {
  it("initializes with brainstorming phase", () => {
    const engine = new WorkflowEngine("wf1");
    expect(engine.getCurrentPhase()).toBe("brainstorming");
    expect(engine.getStatus()).toBe("idle");
  });

  it("starts and transitions to running", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    expect(engine.getStatus()).toBe("running");
  });

  it("advances phase when gate passes", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    engine.passGate("brainstorming");
    expect(engine.getCurrentPhase()).toBe("planning");
  });

  it("pauses and resumes", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    engine.pause();
    expect(engine.getStatus()).toBe("paused");
    engine.resume();
    expect(engine.getStatus()).toBe("running");
  });

  it("completes after finishing phase", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    engine.passGate("brainstorming");
    engine.passGate("planning");
    engine.passGate("implementing");
    engine.complete();
    expect(engine.getStatus()).toBe("completed");
  });

  it("emits phase change events", () => {
    const engine = new WorkflowEngine("wf1");
    const events: string[] = [];
    engine.on("phase_changed", (phase) => events.push(phase));
    engine.start();
    engine.passGate("brainstorming");
    expect(events).toContain("planning");
  });
});
