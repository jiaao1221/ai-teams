import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const wf = new WorkflowRepository(db).findById(id);
  if (!wf) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  const run = new WorkflowRunRepository(db).create({ projectId: wf.projectId, workflowId: id });
  return NextResponse.json(run, { status: 201 });
}
