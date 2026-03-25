import { NextRequest, NextResponse } from "next/server";
import { TeamsOrchestrator } from "@/lib/teams";

export const runtime = "nodejs";

// 全局Orchestrator实例（开发环境简单实现）
let orchestrator: TeamsOrchestrator | null = null;

function getOrchestrator(): TeamsOrchestrator {
  if (!orchestrator) {
    orchestrator = new TeamsOrchestrator();
    // 注册默认Agent
    orchestrator.registerAgents([
      { id: 'dev-001', type: 'developer', capabilities: ['typescript', 'react'], maxConcurrentTasks: 1 },
      { id: 'dev-002', type: 'developer', capabilities: ['typescript', 'node'], maxConcurrentTasks: 1 },
      { id: 'dev-003', type: 'developer', capabilities: ['python'], maxConcurrentTasks: 1 },
      { id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 3 },
    ]);
  }
  return orchestrator;
}

// 获取Teams状态
export async function GET() {
  try {
    const orch = getOrchestrator();
    const status = orch.getStatus();

    return NextResponse.json({
      success: true,
      data: {
        ...status,
        agents: orch.getAgents().map(a => ({
          id: a.id,
          type: a.type,
          status: a.status,
          capabilities: a.capabilities,
          currentTasks: a.currentTasks,
        })),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: String(err) },
      { status: 500 }
    );
  }
}

// 添加新任务
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const orch = getOrchestrator();

    const task = orch.addTask({
      title: body.title,
      description: body.description || '',
      targetFiles: body.targetFiles || [],
      dependencies: body.dependencies || [],
      requiredCapabilities: body.requiredCapabilities || [],
      priority: body.priority || 5,
      estimatedComplexity: body.estimatedComplexity || 'M',
      maxRetries: body.maxRetries || 2,
    });

    return NextResponse.json({
      success: true,
      data: { task },
    }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: String(err) },
      { status: 500 }
    );
  }
}
