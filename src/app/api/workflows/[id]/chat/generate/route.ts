import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { BrainstormChatService } from "@/lib/orchestrator/brainstorm-chat";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { WorkflowRunner } from "@/lib/orchestrator/runner";
import { PhaseGraph } from "@/lib/orchestrator/phase-graph";
import { createAnthropicProvider } from "@/lib/llm/anthropic";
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

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const apiKey = req.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;
  const db = getDb();

  const wfRepo = new WorkflowRepository(db);
  const wf = wfRepo.findById(id);
  if (!wf) return NextResponse.json({ error: "工作流不存在" }, { status: 404 });

  const service = new BrainstormChatService(db, (key) =>
    createAnthropicProvider(key || apiKey || process.env.ANTHROPIC_API_KEY!)
  );
  const spec = await service.generateSpec(id);

  const runRepo = new WorkflowRunRepository(db);
  const run = runRepo.findLatestByWorkflow(id);
  if (!run) return NextResponse.json({ error: "未找到运行记录" }, { status: 404 });

  const engine = new WorkflowEngine(id, buildDefaultGraph());
  const runner = new WorkflowRunner(db, engine, wf.projectId, id);
  runner.setEvaluator(createGateEvaluator({
    apiKey: apiKey ?? undefined,
    projectId: wf.projectId,
    provider: "anthropic",
    model: "claude-sonnet-4-6",
  }));
  await runner.resumeAfterBrainstorming(run.id, spec.content);

  const workflow = wfRepo.findById(id);
  const latestSpec = new ArtifactRepository(db).findLatestByProjectAndType(wf.projectId, "spec");

  return NextResponse.json({ artifactId: latestSpec?.id, runId: run.id, status: workflow?.status || "running" });
}
