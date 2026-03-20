import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { GateRepository } from "@/lib/db/repositories/gate";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { WorkflowRunner } from "@/lib/orchestrator/runner";
import { PhaseGraph } from "@/lib/orchestrator/phase-graph";
import { createGateEvaluator } from "@/lib/orchestrator/create-gate-evaluator";

export const runtime = "nodejs";

function buildDefaultGraph(): PhaseGraph {
  const graph = new PhaseGraph();
  graph.addSequence([
    "discovery", "brainstorming", "planning", "detailed_design",
    "implementing", "security_audit", "finishing",
  ]);
  graph.addConditionalEdge("security_audit", "implementing", "security_failed");
  return graph;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; gateId: string }> },
) {
  const { id, gateId } = await params;
  const { feedback } = await req.json();
  const db = getDb();
  const apiKey = req.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;

  const wfRepo = new WorkflowRepository(db);
  const wf = wfRepo.findById(id);
  if (!wf) return NextResponse.json({ error: "工作流不存在" }, { status: 404 });

  const gateRepo = new GateRepository(db);
  const gate = gateRepo.findById(gateId);
  if (!gate || gate.workflowId !== id) return NextResponse.json({ error: "Gate not found" }, { status: 404 });

  const runRepo = new WorkflowRunRepository(db);
  const run = runRepo.findLatestByWorkflow(id);
  if (!run) return NextResponse.json({ error: "No active run found" }, { status: 404 });

  const engine = new WorkflowEngine(id, buildDefaultGraph());
  const runner = new WorkflowRunner(db, engine, wf.projectId, id);
  runner.setEvaluator(createGateEvaluator({
    apiKey: apiKey ?? undefined,
    projectId: wf.projectId,
    provider: "anthropic",
    model: "claude-sonnet-4-6",
  }));
  await runner.resumeAfterGateDecision(run.id, gateId, { approved: false, feedback });

  const workflow = wfRepo.findById(id);
  return NextResponse.json({ status: workflow?.status || "paused" });
}
