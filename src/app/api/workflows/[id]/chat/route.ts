import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { BrainstormChatService } from "@/lib/orchestrator/brainstorm-chat";
import { createAnthropicProvider } from "@/lib/llm/anthropic";

export const runtime = "nodejs";

function makeService() {
  const db = getDb();
  return new BrainstormChatService(db, (apiKey) =>
    createAnthropicProvider(apiKey || process.env.ANTHROPIC_API_KEY!)
  );
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const service = makeService();
  return NextResponse.json(service.getConversation(id));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { message } = await req.json();
  const apiKey = req.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;
  const service = makeService();
  const result = await service.sendMessage({ workflowId: id, message, apiKey: apiKey ?? undefined });
  return NextResponse.json(result);
}
