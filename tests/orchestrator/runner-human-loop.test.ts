import { describe, it, expect, beforeEach, vi } from "vitest";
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
import { TaskRepository } from "@/lib/db/repositories/task";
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
let taskRepo: TaskRepository;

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
    taskRepo = new TaskRepository(db);
    const agentRepo = new AgentRepository(db);

    const project = projectRepo.create({ name: "Test Project", description: "A test project" });
    projectId = project.id;
    const workflow = workflowRepo.create({ projectId });
    workflowId = workflow.id;
    const run = runRepo.create({ projectId, workflowId });
    runId = run.id;

    agentRepo.create({
      name: "brainstorm-agent",
      role: "brainstormer",
      systemPrompt: "test",
      llmConfig: { model: "test" },
    });

    const engine = new WorkflowEngine(workflowId);
    runner = new WorkflowRunner(db, engine, projectId, workflowId);
  });

  describe("start()", () => {
    it("pauses immediately at brainstorming and emits brainstorm_chat_started", async () => {
      await runner.start(runId);
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
      const events = eventRepo.findByRun(runId);
      expect(events.some((e) => e.type === "brainstorm_chat_started")).toBe(true);
    });

    it("creates gate records for all phase transitions", async () => {
      await runner.start(runId);
      const gates = gateRepo.findByWorkflow(workflowId);
      expect(gates.length).toBeGreaterThan(0);
      expect(gates.some((g) => g.fromPhase === "brainstorming" && g.toPhase === "ui_design")).toBe(true);
    });

    it("does not create duplicate gate records on second call", async () => {
      await runner.start(runId);
      const gatesBefore = gateRepo.findByWorkflow(workflowId);
      await runner.start(runId);
      const gatesAfter = gateRepo.findByWorkflow(workflowId);
      expect(gatesAfter.length).toBe(gatesBefore.length);
    });
  });

  describe("resumeAfterBrainstorming()", () => {
    const validSpec = "# Spec\n## 1. Goals\nBuild a widget\n## 2. User Stories\nAs a user I want...";

    it("stores the brainstorming artifact", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const artifact = artifactRepo.findLatestByProjectAndType(projectId, "spec");
      expect(artifact).toBeDefined();
      expect(artifact!.content).toBe(validSpec);
    });

    it("does not duplicate the spec artifact when the same content already exists", async () => {
      await runner.start(runId);
      artifactRepo.create({
        projectId,
        type: "spec",
        name: "Design Specification",
        content: validSpec,
        producedBy: "brainstorm-agent",
      });
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));

      await runner.resumeAfterBrainstorming(runId, validSpec);

      expect(artifactRepo.findByProjectAndType(projectId, "spec")).toHaveLength(1);
    });

    it("pauses for human review even when eval passes (brainstorming->ui_design is human-required)", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(PASSING_EVAL));

      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find((g) => g.fromPhase === "brainstorming")!;
      expect(bsGate.status).toBe("waiting_human");
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
    });

    it("pauses for human review when at least one applicable check passes", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find((g) => g.fromPhase === "brainstorming");
      expect(bsGate!.status).toBe("waiting_human");
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
      const events = eventRepo.findByRun(runId);
      const waitingEvent = events.find((e) => e.type === "gate_waiting_human");
      expect(waitingEvent).toBeDefined();
      expect(waitingEvent?.payload).toMatchObject({ gateId: bsGate?.id });
    });

    it("pauses for human review even when allApplicableFailed=true (brainstorming->ui_design is human-required)", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(AUTO_REJECT_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);
      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find((g) => g.fromPhase === "brainstorming");
      expect(bsGate!.status).toBe("waiting_human");
      expect(workflowRepo.findById(workflowId)?.status).toBe("paused");
      expect(runRepo.findById(runId)?.status).toBe("paused");
      const events = eventRepo.findByRun(runId);
      expect(events.some((e) => e.type === "gate_waiting_human")).toBe(true);
    });
  });

  describe("resumeAfterGateDecision()", () => {
    const validSpec = "# Spec\nSome content";

    it("advances to next phase when decision is approved and continues execution", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find((g) => g.fromPhase === "brainstorming")!;
      const executeTask = vi.spyOn(runner as never, "executeTask").mockResolvedValue("continued output");

      const decision: GateDecision = { approved: true };
      await runner.resumeAfterGateDecision(runId, bsGate.id, decision);

      const updatedGate = gateRepo.findById(bsGate.id)!;
      expect(updatedGate.status).toBe("passed");
      expect(updatedGate.humanDecision).toBe("approved");
      expect(runRepo.findById(runId)?.status).not.toBe("failed");
      expect(executeTask).toHaveBeenCalled();
    });

    it("retries from the source phase when decision is rejected", async () => {
      await runner.start(runId);
      runner.setEvaluator(makeMockEvaluator(WAITING_HUMAN_EVAL));
      await runner.resumeAfterBrainstorming(runId, validSpec);

      const gates = gateRepo.findByWorkflow(workflowId);
      const bsGate = gates.find((g) => g.fromPhase === "brainstorming")!;

      // Mock executeTask so the retry doesn't hit real LLM
      const executeTask = vi.spyOn(runner as never, "executeTask").mockResolvedValue("retry output");

      const decision: GateDecision = { approved: false, feedback: "Needs more detail" };
      await runner.resumeAfterGateDecision(runId, bsGate.id, decision);

      const updatedGate = gateRepo.findById(bsGate.id)!;
      expect(updatedGate.humanDecision).toBe("rejected");
      expect(updatedGate.humanFeedback).toBe("Needs more detail");
      // After reject the runner re-executes the phase and hits the next gate
      expect(executeTask).toHaveBeenCalled();
      const events = eventRepo.findByRun(runId);
      expect(events.some((e) => e.type === "gate_rejected_retry")).toBe(true);
    });
  });
});
