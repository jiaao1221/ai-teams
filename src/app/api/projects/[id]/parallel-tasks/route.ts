import { NextRequest } from "next/server";
import { createDb } from "@/lib/db";
import { ParallelDevTaskRepository } from "@/lib/db/repositories/parallel-dev-task";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: projectId } = await params;
  const { searchParams } = new URL(req.url);
  const runId = searchParams.get("runId");

  if (!runId) {
    return Response.json({ error: "runId required" }, { status: 400 });
  }

  const db = createDb(process.env.DATABASE_URL || "./data/ai-teams.db");
  const repo = new ParallelDevTaskRepository(db);

  const tasks = repo.findByWorkflowRun(runId);

  const stats = {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === "pending").length,
    running: tasks.filter((t) => t.status === "running").length,
    reviewing: tasks.filter((t) => t.status === "reviewing").length,
    completed: tasks.filter((t) => t.status === "completed").length,
    failed: tasks.filter((t) => t.status === "failed").length,
  };

  return Response.json({ tasks, stats });
}
