import { describe, it, expect, vi, beforeEach } from "vitest";
import { createTestDb } from "../lib/db/helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { GateRepository } from "@/lib/db/repositories/gate";
import { EventRepository } from "@/lib/db/repositories/event";

const getDb = vi.hoisted(() => vi.fn());
const createAnthropicProvider = vi.hoisted(() => vi.fn(() => ({ name: "anthropic", chat: vi.fn() })));
const createGateEvaluator = vi.hoisted(() => vi.fn(() => ({ evaluate: vi.fn() })));
const nextJson = vi.hoisted(() => vi.fn((body: unknown, init?: ResponseInit) => ({ body, init })));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    getDb,
  };
});
vi.mock("@/lib/llm/anthropic", () => ({ createAnthropicProvider }));
vi.mock("@/lib/orchestrator/create-gate-evaluator", () => ({ createGateEvaluator }));
vi.mock("next/server", () => ({
  NextResponse: { json: nextJson },
}));

describe("workflow routes integration fixes", () => {
  let db: ReturnType<typeof createTestDb>;
  let projectId: string;
  let workflowId: string;
  let gateId: string;

  beforeEach(() => {
    vi.clearAllMocks();
    db = createTestDb();
    getDb.mockReturnValue(db);

    const project = new ProjectRepository(db).create({ name: "Route Project", description: "desc" });
    projectId = project.id;
    const workflow = new WorkflowRepository(db).create({ projectId });
    workflowId = workflow.id;
    new WorkflowRunRepository(db).create({ projectId, workflowId });
    gateId = new GateRepository(db).create({
      workflowId,
      name: "gate:brainstorming-to-planning",
      type: "hybrid",
      fromPhase: "brainstorming",
      toPhase: "planning",
      conditions: [],
    }).id;
  });

  it("run route clears stale workflow events and wires a real gate evaluator", async () => {
    const existingRun = new WorkflowRunRepository(db).findLatestByWorkflow(workflowId)!;
    new EventRepository(db).append({
      workflowId,
      runId: existingRun.id,
      type: "brainstorm_ready_to_generate",
      payload: { ready: true },
    });

    const { POST } = await import("@/app/api/workflows/[id]/run/route");
    const req = { headers: new Headers({ "x-api-key": "test-key" }) } as Request;

    await POST(req as never, { params: Promise.resolve({ id: workflowId }) });

    expect(createGateEvaluator).toHaveBeenCalledWith(expect.objectContaining({
      apiKey: "test-key",
      projectId,
      provider: "anthropic",
    }));
    expect(new EventRepository(db).findByWorkflow(workflowId)).toEqual(
      expect.not.arrayContaining([
        expect.objectContaining({ type: "brainstorm_ready_to_generate" }),
      ]),
    );
  });

  it("approve route rejects gates that do not belong to the workflow", async () => {
    const otherWorkflow = new WorkflowRepository(db).create({ projectId });
    const otherGate = new GateRepository(db).create({
      workflowId: otherWorkflow.id,
      name: "gate:other",
      type: "hybrid",
      fromPhase: "brainstorming",
      toPhase: "planning",
      conditions: [],
    });

    const { POST } = await import("@/app/api/workflows/[id]/gates/[gateId]/approve/route");
    const req = { headers: new Headers({ "x-api-key": "test-key" }) } as Request;

    await POST(req as never, { params: Promise.resolve({ id: workflowId, gateId: otherGate.id }) });

    expect(nextJson).toHaveBeenCalledWith({ error: "Gate not found" }, { status: 404 });
  });

  it("reject route rejects gates that do not belong to the workflow", async () => {
    const otherWorkflow = new WorkflowRepository(db).create({ projectId });
    const otherGate = new GateRepository(db).create({
      workflowId: otherWorkflow.id,
      name: "gate:other",
      type: "hybrid",
      fromPhase: "brainstorming",
      toPhase: "planning",
      conditions: [],
    });

    const { POST } = await import("@/app/api/workflows/[id]/gates/[gateId]/reject/route");
    const req = {
      headers: new Headers({ "x-api-key": "test-key" }),
      json: async () => ({ feedback: "bad gate" }),
    } as Request;

    await POST(req as never, { params: Promise.resolve({ id: workflowId, gateId: otherGate.id }) });

    expect(nextJson).toHaveBeenCalledWith({ error: "Gate not found" }, { status: 404 });
  });
});
