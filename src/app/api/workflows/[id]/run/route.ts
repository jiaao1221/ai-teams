import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { getDb } from "@/lib/db";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { EventRepository } from "@/lib/db/repositories/event";
import { TaskRepository } from "@/lib/db/repositories/task";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";
import { GateRepository } from "@/lib/db/repositories/gate";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { WorkflowRunner } from "@/lib/orchestrator/runner";
import { PhaseGraph } from "@/lib/orchestrator/phase-graph";
import { createGateEvaluator } from "@/lib/orchestrator/create-gate-evaluator";

export const runtime = "nodejs";
export const maxDuration = 300;

// Load .env.local eagerly
try {
  const envContent = readFileSync(join(process.cwd(), ".env.local"), "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (value && !process.env[key]) process.env[key] = value;
  }
} catch {}


function buildDefaultGraph(): PhaseGraph {
  const graph = new PhaseGraph()
  graph.addSequence([
    'discovery', 'brainstorming', 'planning', 'detailed_design',
    'implementing', 'security_audit', 'finishing',
  ])
  graph.addConditionalEdge('security_audit', 'implementing', 'security_failed')
  return graph
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const apiKey = req.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;
  const wfRepo = new WorkflowRepository(db);
  const wf = wfRepo.findById(id);
  if (!wf) return NextResponse.json({ error: "工作流不存在" }, { status: 404 });

  if (wf.status === "running") {
    const runRepo = new WorkflowRunRepository(db);
    const runs = runRepo.findByProject(wf.projectId);
    const activeRun = runs.find(r => r.status === "running");
    if (activeRun && (Date.now() - new Date(activeRun.startedAt).getTime()) < 180000) {
      return NextResponse.json({ error: "工作流正在运行中，请等待完成后再试" }, { status: 409 });
    }
    if (activeRun) runRepo.complete(activeRun.id, "failed");
  }

  // Clean up
  new TaskRepository(db).deleteByWorkflow(id);
  new ArtifactRepository(db).deleteByProject(wf.projectId);
  new GateRepository(db).deleteByWorkflow(id);
  new EventRepository(db).deleteByWorkflow(id);
  wfRepo.updateStatus(id, "idle");
  new ProjectRepository(db).update(wf.projectId, { phase: "brainstorming" });

  const run = new WorkflowRunRepository(db).create({ projectId: wf.projectId, workflowId: id });

  try {
    const engine = new WorkflowEngine(id, buildDefaultGraph());
    const runner = new WorkflowRunner(db, engine, wf.projectId, id);
    runner.setEvaluator(createGateEvaluator({
      apiKey: apiKey ?? undefined,
      projectId: wf.projectId,
      provider: "anthropic",
      model: "claude-sonnet-4-6",
    }));
    await runner.start(run.id);
    return NextResponse.json(new WorkflowRunRepository(db).findById(run.id), { status: 201 });
  } catch (err) {
    wfRepo.updateStatus(id, "failed");
    new WorkflowRunRepository(db).complete(run.id, "failed");
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
