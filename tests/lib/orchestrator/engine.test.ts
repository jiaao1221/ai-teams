import { describe, it, expect } from "vitest";
import { WorkflowEngine } from "@/lib/orchestrator/engine";

describe("WorkflowEngine", () => {
  it("initializes with null phase before start", () => {
    const engine = new WorkflowEngine("wf1");
    expect(engine.getCurrentPhase()).toBeNull();
    expect(engine.getStatus()).toBe("idle");
  });

  it("starts at discovery phase (V2 default)", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    expect(engine.getCurrentPhase()).toBe("discovery");
    expect(engine.getStatus()).toBe("running");
  });

  it("advances phase when gate passes", () => {
    const engine = new WorkflowEngine("wf1");
    engine.start();
    engine.passGate("discovery");
    expect(engine.getCurrentPhase()).toBe("brainstorming");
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
    engine.passGate("discovery");
    engine.passGate("brainstorming");
    engine.passGate("planning");
    engine.passGate("detailed_design");
    engine.passGate("implementing");
    engine.passGate("security_audit");
    engine.passGate("finishing");
    engine.passGate("delivery");
    engine.passGate("operations");
    engine.complete();
    expect(engine.getStatus()).toBe("completed");
  });

  it("emits phase change events", () => {
    const engine = new WorkflowEngine("wf1");
    const events: string[] = [];
    engine.on("phase_changed", (phase) => events.push(phase));
    engine.start();
    engine.passGate("discovery");
    expect(events).toContain("brainstorming");
  });
});
