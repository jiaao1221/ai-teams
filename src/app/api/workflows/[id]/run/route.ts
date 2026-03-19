import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { AgentRuntime } from "@/lib/agents/runtime";
import { WorkflowRunner } from "@/lib/orchestrator/runner";

export const runtime = "nodejs";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const wf = new WorkflowRepository(db).findById(id);
  if (!wf) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  const run = new WorkflowRunRepository(db).create({ projectId: wf.projectId, workflowId: id });

  const engine = new WorkflowEngine(id);
  const agentRuntime = new AgentRuntime();
  const runner = new WorkflowRunner(db, engine, agentRuntime, wf.projectId, id);

  // Fire and forget — runner updates DB status as it progresses
  runner.run(run.id).catch((err) => {
    console.error(`Workflow run ${run.id} failed:`, err);
    new WorkflowRunRepository(db).complete(run.id, "failed");
  });

  return NextResponse.json(run, { status: 201 });
}
