import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { EventRepository } from "@/lib/db/repositories/event";

export const runtime = "nodejs";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const workflowRepo = new WorkflowRepository(db);
  const runRepo = new WorkflowRunRepository(db);
  const eventRepo = new EventRepository(db);

  const wf = workflowRepo.findById(id);
  if (!wf) {
    return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  }
  if (wf.status !== "running" && wf.status !== "paused") {
    return NextResponse.json({ error: "Workflow is not active" }, { status: 400 });
  }

  // Find the active run
  const activeRun = runRepo.findLatestByWorkflow(id);

  // Stop workflow and run
  workflowRepo.updateStatus(id, "failed");
  if (activeRun) {
    runRepo.complete(activeRun.id, "failed");
    eventRepo.append({
      workflowId: id,
      runId: activeRun.id,
      type: "workflow_stopped",
      payload: { message: "用户手动终止工作流" },
    });
  }

  return NextResponse.json({ status: "failed", message: "Workflow stopped" });
}
