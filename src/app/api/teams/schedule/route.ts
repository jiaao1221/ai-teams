import { NextRequest, NextResponse } from "next/server";
import { TeamsOrchestrator } from "@/lib/teams";

export const runtime = "nodejs";

let orchestrator: TeamsOrchestrator | null = null;

function getOrchestrator(): TeamsOrchestrator {
  if (!orchestrator) {
    orchestrator = new TeamsOrchestrator();
    orchestrator.registerAgents([
      { id: 'dev-001', type: 'developer', capabilities: ['typescript', 'react'], maxConcurrentTasks: 1 },
      { id: 'dev-002', type: 'developer', capabilities: ['typescript', 'node'], maxConcurrentTasks: 1 },
      { id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 3 },
    ]);
  }
  return orchestrator;
}

// 触发任务调度
export async function POST() {
  try {
    const orch = getOrchestrator();
    const assignments = await orch.scheduleTasks();

    return NextResponse.json({
      success: true,
      data: {
        assigned: assignments,
        status: orch.getStatus(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: String(err) },
      { status: 500 }
    );
  }
}
