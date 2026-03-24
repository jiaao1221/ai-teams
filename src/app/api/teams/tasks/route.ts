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

// 获取所有任务
export async function GET() {
  try {
    const orch = getOrchestrator();
    const status = orch.getStatus();

    // 获取所有任务详情（简化版，实际可能需要分页）
    const pendingTasks = orch.getPendingTasks();

    return NextResponse.json({
      success: true,
      data: {
        stats: status,
        pending: pendingTasks,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: String(err) },
      { status: 500 }
    );
  }
}
