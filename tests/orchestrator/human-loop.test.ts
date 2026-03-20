import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../lib/db/helpers";
import { getPausedGateContext } from "@/lib/orchestrator/human-loop";
import { GateRepository } from "@/lib/db/repositories/gate";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";

describe("getPausedGateContext", () => {
  let db: ReturnType<typeof createTestDb>;
  let workflowId: string;
  let gateRepo: GateRepository;

  beforeEach(() => {
    db = createTestDb();
    const projectRepo = new ProjectRepository(db);
    const workflowRepo = new WorkflowRepository(db);
    const runRepo = new WorkflowRunRepository(db);

    const project = projectRepo.create({ name: "Test", description: "" });
    const workflow = workflowRepo.create({ projectId: project.id });
    workflowId = workflow.id;
    runRepo.create({ projectId: project.id, workflowId });

    gateRepo = new GateRepository(db);
  });

  it("returns null when no gate is waiting_human", () => {
    const result = getPausedGateContext(db, workflowId);
    expect(result).toBeNull();
  });

  it("loads paused gate review context from persisted DB state", () => {
    const gate = gateRepo.create({
      workflowId,
      name: "Review Gate",
      type: "human",
      fromPhase: "planning",
      toPhase: "implementing",
      conditions: [],
    });
    gateRepo.updateStatus(gate.id, "waiting_human");

    const evalResult = { passed: false, allApplicableFailed: true, sections: [] };
    gateRepo.updateEvalResult(gate.id, evalResult);

    const ctx = getPausedGateContext(db, workflowId);
    expect(ctx).not.toBeNull();
    expect(ctx!.gate.id).toBe(gate.id);
    expect(ctx!.gate.status).toBe("waiting_human");
    expect(ctx!.run).toBeDefined();
  });

  it("returns the latest run alongside the gate", () => {
    const gate = gateRepo.create({
      workflowId,
      name: "Gate",
      type: "human",
      fromPhase: "a",
      toPhase: "b",
      conditions: [],
    });
    gateRepo.updateStatus(gate.id, "waiting_human");

    const ctx = getPausedGateContext(db, workflowId);
    expect(ctx!.run.workflowId).toBe(workflowId);
  });

  it("returns null after gate is no longer waiting_human", () => {
    const gate = gateRepo.create({
      workflowId,
      name: "Gate",
      type: "human",
      fromPhase: "a",
      toPhase: "b",
      conditions: [],
    });
    gateRepo.updateStatus(gate.id, "waiting_human");
    gateRepo.updateStatus(gate.id, "passed");

    const ctx = getPausedGateContext(db, workflowId);
    expect(ctx).toBeNull();
  });
});
