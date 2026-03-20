import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { GateRepository } from "@/lib/db/repositories/gate";
import { DB } from "@/lib/db";

describe("GateRepository", () => {
  let db: DB;
  let repo: GateRepository;
  let workflowId: string;

  beforeEach(() => {
    db = createTestDb();
    const pRepo = new ProjectRepository(db);
    const wRepo = new WorkflowRepository(db);
    const p = pRepo.create({ name: "P", description: "" });
    const w = wRepo.create({ projectId: p.id });
    workflowId = w.id;
    repo = new GateRepository(db);
  });

  it("creates and checks a gate", () => {
    const g = repo.create({
      workflowId,
      name: "设计审查",
      type: "hybrid",
      fromPhase: "brainstorming",
      toPhase: "planning",
      conditions: [{ type: "artifact_exists", target: "spec", met: false }],
    });
    expect(g.status).toBe("pending");
    const updated = repo.updateStatus(g.id, "passed");
    expect(updated.status).toBe("passed");
  });

  it("finds gates by workflow", () => {
    repo.create({ workflowId, name: "G1", type: "auto", fromPhase: "a", toPhase: "b", conditions: [] });
    repo.create({ workflowId, name: "G2", type: "human", fromPhase: "b", toPhase: "c", conditions: [] });
    expect(repo.findByWorkflow(workflowId)).toHaveLength(2);
  });

  it("stores evalResult and human decision metadata", () => {
    const gate = repo.create({ workflowId, name: "G1", type: "hybrid", fromPhase: "brainstorming", toPhase: "planning", conditions: [] });
    repo.updateEvalResult(gate.id, { passed: false, average: 2.7, structureErrors: ["missing section"], scores: [], feedback: "fix it" });
    const updated = repo.updateHumanDecision(gate.id, "rejected", "needs clearer requirements");
    expect(updated.humanDecision).toBe("rejected");
    expect(JSON.parse(updated.evalResult!)).toMatchObject({ average: 2.7 });
  });

  it("finds gates waiting for human review", () => {
    const g = repo.create({ workflowId, name: "G1", type: "hybrid", fromPhase: "brainstorming", toPhase: "planning", conditions: [] });
    repo.updateStatus(g.id, "waiting_human");
    const waiting = repo.findWaitingHuman(workflowId);
    expect(waiting).toHaveLength(1);
    expect(waiting[0].id).toBe(g.id);
  });
});
