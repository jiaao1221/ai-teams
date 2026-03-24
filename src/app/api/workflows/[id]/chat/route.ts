import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { BrainstormChatService } from "@/lib/orchestrator/brainstorm-chat";
import { createAnthropicProvider, getAnthropicApiKey } from "@/lib/llm/anthropic";

export const runtime = "nodejs";

function makeService() {
  const db = getDb();
  return new BrainstormChatService(db, (apiKey) =>
    createAnthropicProvider(apiKey || getAnthropicApiKey()!)
  );
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const service = makeService();
  return NextResponse.json(service.getConversation(id));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { message } = await req.json();
    const apiKey = req.headers.get("x-api-key") || getAnthropicApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: "Missing API key. Set ANTHROPIC_API_KEY in .env.local" }, { status: 400 });
    }
    const service = makeService();
    const result = await service.sendMessage({ workflowId: id, message, apiKey });
    return NextResponse.json(result);
  } catch (error) {
    console.error("Chat API error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
