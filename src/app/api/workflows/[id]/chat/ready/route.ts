import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { BrainstormChatService } from "@/lib/orchestrator/brainstorm-chat";
import { createAnthropicProvider, getAnthropicApiKey } from "@/lib/llm/anthropic";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const apiKey = req.headers.get("x-api-key") || getAnthropicApiKey();
  const db = getDb();

  try {
    const service = new BrainstormChatService(db, (key) =>
      createAnthropicProvider(key || apiKey || getAnthropicApiKey()!)
    );
    await service.setReadyToGenerate(id);
    return NextResponse.json({ ready: true });
  } catch (err) {
    return NextResponse.json(
      { error: String(err) },
      { status: 500 }
    );
  }
}
