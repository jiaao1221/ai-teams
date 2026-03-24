import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { GateRepository } from "@/lib/db/repositories/gate";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { WorkflowRunner } from "@/lib/orchestrator/runner";
import { buildDefaultGraph } from "@/lib/orchestrator/default-graph";
import { createGateEvaluator } from "@/lib/orchestrator/create-gate-evaluator";
import { getAnthropicApiKey } from "@/lib/llm/anthropic";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; gateId: string }> },
) {
  const { id, gateId } = await params;
  const { feedback } = await req.json();
  const db = getDb();
  const apiKey = req.headers.get("x-api-key") || getAnthropicApiKey();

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
    model: process.env.ANTHROPIC_MODEL || "kimi-k2.5",
  }));
  await runner.resumeAfterGateDecision(run.id, gateId, { approved: false, feedback });

  const workflow = wfRepo.findById(id);
  return NextResponse.json({ status: workflow?.status || "paused" });
}
