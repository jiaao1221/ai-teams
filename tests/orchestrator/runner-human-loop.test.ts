import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../lib/db/helpers";
import { WorkflowRunner, GateDecision } from "@/lib/orchestrator/runner";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { GateRepository } from "@/lib/db/repositories/gate";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { EventRepository } from "@/lib/db/repositories/event";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";
import { AgentRepository } from "@/lib/db/repositories/agent";
import type { DB } from "@/lib/db";
import type { GateEvalResult } from "@/lib/orchestrator/gate-evaluator";

let db: DB;
let projectId: string;
let workflowId: string;
let runId: string;
let runner: WorkflowRunner;
let gateRepo: GateRepository;
let workflowRepo: WorkflowRepository;
let runRepo: WorkflowRunRepository;
let eventRepo: EventRepository;
let artifactRepo: ArtifactRepository;

/** Stub evaluator that returns a configurable result */
function makeMockEvaluator(result: GateEvalResult) {
  return {
    evaluate: async () => result,
  };
}

const PASSING_EVAL: GateEvalResult = {
  passed: true,
  allApplicableFailed: false,
  scores: [{ dimension: "test", score: 5, reason: "ok" }],
  average: 5,
  structureErrors: [],
  feedback: "",
};

const WAITING_HUMAN_EVAL: GateEvalResult = {
  passed: false,
  allApplicableFailed: false,
  scores: [{ dimension: "test", score: 2, reason: "needs work" }],
  average: 2,
  structureErrors: [],
  feedback: "Please improve the spec",
};

const AUTO_REJECT_EVAL: GateEvalResult = {
  passed: false,
  allApplicableFailed: true,
  scores: [{ dimension: "test", score: 1, reason: "bad" }],
  average: 1,
  structureErrors: ["Missing section A"],
  feedback: "Spec is fundamentally incomplete",
};

describe("WorkflowRunner start/resume (human-in-the-loop)", () => {
  beforeEach(() => {
    db = createTestDb();
    const projectRepo = new ProjectRepository(db);
    workflowRepo = new WorkflowRepository(db);
    runRepo = new WorkflowRunRepository(db);
    gateRepo = new GateRepository(db);
    eventRepo = new EventRepository(db);
    artifactRepo = new ArtifactRepository(db);
    const agentRepo = new AgentRepository(db);

    const project = projectRepo.create({ name: "Test Project", description: "A test project" });
    projectId = project.id;
    const workflow = workflowRepo.create({ projectId });
    workflowId = workflow.id;
    const run = runRepo.create({ projectId, workflowId });
    runId = run.id;

    // Create a brainstorm agent so the runner can find one
    agentRepo.create({
      name: "brainstorm-agent",
      role: "brainstormer",
      systemPrompt: "test",
      llmConfig: { model: "test" },
    });

    const engine = new WorkflowEngine(workflowId);
    runner = new WorkflowRunner(db, engine, projectId, workflowId);
  });

  // --- start() tests ---

  describe("start()", () => {
    it("pauses immediately at brainstorming and emits brainstorm_chat_started", async () => {
      await runner.start(runId);
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
      const events = eventRepo.findByRun(runId);
      expect(events.some(e => e.type === "brainstorm_chat_started")).toBe(true);
    });

    it("creates gate records for all phase transitions", async () => {
      await runner.start(runId);
      const gates = gateRepo.findByWorkflow(workflowId);
      expect(gates.length).toBeGreaterThan(0);
      // Should have a gate from brainstorming to planning
      expect(gates.some(g => g.fromPhase === "brainstorming" && g.toPhase === "planning")).toBe(true);
    });

    it("does not create duplicate gate records on second call", async () => {
      await runner.start(runId);
      const gatesBefore = gateRepo.findByWorkflow(workflowId);
      await runner.start(runId);
      const gatesAfter = gateRepo.findByWorkflow(workflowId);
      expect(gatesAfter.length).toBe(gatesBefore.length);
    });

    it("returns without blocking (non-async wait)", async () => {
      const startTime = Date.now();
      await runner.start(runId);
      const elapsed = Date.now() - startTime;
      // Should return nearly instantly, not wait for user input
      expect(elapsed).toBeLessThan(1000);
    });
  });

  // --- resumeAfterBrainstorming() tests ---

  describe("resumeAfterBrainstorming()", () => {
    const validSpec = "# Spec\n## 1. Goals\nBuild a widget\n## 2. User Stories\nAs a user I want...";

    it("stores the brainstorming artifact", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(PASSING_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const artifact = artifactRepo.findLatestByProjectAndType(projectId, "spec");
      expect(artifact).toBeDefined();
      expect(artifact!.content).toBe(validSpec);
    });

    it("auto-passes when evaluator says passed=true and continues", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(PASSING_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming");
      expect(bsGate!.status).toBe("passed");
      // Workflow should be running again (moved past brainstorming)
      expect(workflowRepo.findById(workflowId)?.status).toBe("running");
      expect(runRepo.findById(runId)?.status).toBe("running");
    });

    it("pauses for human review when at least one applicable check passes", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming");
      expect(bsGate!.status).toBe("waiting_human");
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
      const events = eventRepo.findByRun(runId);
      expect(events.some(e => e.type === "gate_waiting_human")).toBe(true);
    });

    it("auto-rejects when allApplicableFailed=true and stays paused with feedback", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(AUTO_REJECT_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming");
      // Auto-reject keeps gate pending (not waiting_human) — user must retry
      expect(bsGate!.status).toBe("pending");
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
      const events = eventRepo.findByRun(runId);
      expect(events.some(e => e.type === "gate_auto_rejected")).toBe(true);
    });

    it("persists evalResult on the gate record", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming");
      expect(bsGate!.evalResult).toBeDefined();
      const stored = JSON.parse(bsGate!.evalResult as string);
      expect(stored.passed).toBe(false);
    });
  });
  describe("resumeAfterGateDecision()", () => {
    const validSpec = "# Spec\nSome content";

    it("advances to next phase when decision is approved", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming")!;
      expect(bsGate.status).toBe("waiting_human");

      const decision: GateDecision = { approved: true };
      await runner.resumeAfterGateDecision(runId, bsGate.id, decision);

      const updatedGate = gateRepo.findById(bsGate.id)!;
      expect(updatedGate.status).toBe("passed");
      expect(updatedGate.humanDecision).toBe("approved");
      expect(workflowRepo.findById(workflowId)?.status).toBe("running");
      expect(runRepo.findById(runId)?.status).toBe("running");
    });

    it("retries from the source phase when decision is rejected", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming")!;

      const decision: GateDecision = { approved: false, feedback: "Needs more detail" };
      await runner.resumeAfterGateDecision(runId, bsGate.id, decision);

      const updatedGate = gateRepo.findById(bsGate.id)!;
      expect(updatedGate.humanDecision).toBe("rejected");
      expect(updatedGate.humanFeedback).toBe("Needs more detail");
      // Should stay paused, waiting for another brainstorming attempt
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
      const events = eventRepo.findByRun(runId);
      expect(events.some(e => e.type === "gate_rejected_retry")).toBe(true);
    });

    it("emits gate_approved event on approval", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming")!;

      await runner.resumeAfterGateDecision(runId, bsGate.id, { approved: true });
      const events = eventRepo.findByRun(runId);
      expect(events.some(e => e.type === "gate_approved")).toBe(true);
    });

    it("resets gate to pending on rejection so it can be re-evaluated", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find(g => g.fromPhase === "brainstorming")!;

      await runner.resumeAfterGateDecision(runId, bsGate.id, { approved: false, feedback: "redo" });
      const updatedGate = gateRepo.findById(bsGate.id)!;
      // Gate goes back to pending so the next brainstorming attempt can re-evaluate
      expect(updatedGate.status).toBe("pending");
    });

    it("approves a waiting-human gate and continues to the next phase", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const gate = gates.find(g => g.fromPhase === "brainstorming")!;

      await runner.resumeAfterGateDecision(runId, gate.id, { approved: true });
      expect(new ProjectRepository(db).findById(projectId)?.phase).toBe("planning");
    });

    it("rejects a waiting-human gate and records human feedback", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const gate = gates.find(g => g.fromPhase === "brainstorming")!;

      await runner.resumeAfterGateDecision(runId, gate.id, { approved: false, feedback: "补充成功标准" });
      expect(gateRepo.findById(gate.id)?.humanFeedback).toBe("补充成功标准");
    });
  });
});
