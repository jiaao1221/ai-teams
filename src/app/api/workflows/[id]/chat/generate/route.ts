import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { BrainstormChatService } from "@/lib/orchestrator/brainstorm-chat";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { WorkflowRunner } from "@/lib/orchestrator/runner";
import { buildDefaultGraph } from "@/lib/orchestrator/default-graph";
import { createAnthropicProvider, getAnthropicApiKey } from "@/lib/llm/anthropic";
import { createGateEvaluator } from "@/lib/orchestrator/create-gate-evaluator";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const apiKey = req.headers.get("x-api-key") || getAnthropicApiKey();
  const db = getDb();

  const wfRepo = new WorkflowRepository(db);
  const wf = wfRepo.findById(id);
  if (!wf) return NextResponse.json({ error: "工作流不存在" }, { status: 404 });

  const service = new BrainstormChatService(db, (key) =>
    createAnthropicProvider(key || apiKey || getAnthropicApiKey()!)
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
    model: process.env.ANTHROPIC_MODEL || "kimi-k2.5",
  }));
  await runner.resumeAfterBrainstorming(run.id, spec.content);

  const workflow = wfRepo.findById(id);
  const latestSpec = new ArtifactRepository(db).findLatestByProjectAndType(wf.projectId, "spec");

  return NextResponse.json({ artifactId: latestSpec?.id, runId: run.id, status: workflow?.status || "running" });
}
