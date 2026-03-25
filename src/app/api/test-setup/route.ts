import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { GateRepository } from "@/lib/db/repositories/gate";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { BrainstormChatService } from "@/lib/orchestrator/brainstorm-chat";
import { createAnthropicProvider, getAnthropicApiKey } from "@/lib/llm/anthropic";

export const runtime = "nodejs";

/**
 * Test Setup API - 用于 E2E 测试设置复杂后端状态
 * 仅在测试环境或开发环境可用
 */
export async function POST(req: NextRequest) {
  // 安全检查：仅在非生产环境可用
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_TEST_SETUP !== "true") {
    return NextResponse.json({ error: "Test setup not allowed in production" }, { status: 403 });
  }

  const db = getDb();
  const { action, data } = await req.json();

  try {
    switch (action) {
      case "setWorkflowStatus": {
        const { workflowId, status } = data;
        const workflowRepo = new WorkflowRepository(db);
        const result = workflowRepo.updateStatus(workflowId, status);
        return NextResponse.json({ success: true, result });
      }

      case "setGateStatus": {
        const { gateId, status, evalResult } = data;
        const gateRepo = new GateRepository(db);
        const result = gateRepo.updateStatus(gateId, status);
        if (evalResult) {
          gateRepo.updateEvalResult(gateId, evalResult);
        }
        return NextResponse.json({ success: true, result });
      }

      case "setGateWaitingHuman": {
        const { workflowId, gateId } = data;
        const gateRepo = new GateRepository(db);
        const workflowRepo = new WorkflowRepository(db);

        // 设置工作流为暂停状态
        workflowRepo.updateStatus(workflowId, "paused");

        // 找到并设置指定的 gate 为 waiting_human
        const targetGateId = gateId || gateRepo.findByWorkflow(workflowId)[0]?.id;
        if (targetGateId) {
          const result = gateRepo.updateStatus(targetGateId, "waiting_human");
          return NextResponse.json({ success: true, result });
        }
        return NextResponse.json({ error: "Gate not found" }, { status: 404 });
      }

      case "setupChatState": {
        const { workflowId, messages = [], readyToGenerate = false } = data;
        const service = new BrainstormChatService(db, (apiKey) =>
          createAnthropicProvider(apiKey || getAnthropicApiKey()!)
        );

        // 添加预设消息
        for (const msg of messages) {
          await service.sendMessage({
            workflowId,
            message: msg.content,
            apiKey: getAnthropicApiKey() ?? undefined,
          });
        }

        // 设置 ready 状态
        if (readyToGenerate) {
          await service.setReadyToGenerate(workflowId);
        }

        return NextResponse.json({ success: true });
      }

      case "createTestProject": {
        const { name, description = "Test project" } = data;
        const projectRepo = new ProjectRepository(db);
        const project = projectRepo.create({ name, description });
        return NextResponse.json({ success: true, project });
      }

      case "resetDatabase": {
        // Note: Database reset requires raw SQLite access which isn't available through Drizzle ORM
        // For E2E tests, tests should clean up after themselves or use unique names
        return NextResponse.json({ success: false, message: "Use unique test names instead of reset" }, { status: 400 });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err) {
    console.error("Test setup error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
