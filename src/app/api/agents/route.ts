import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { AgentRepository } from "@/lib/db/repositories/agent";

function getRepo() { return new AgentRepository(getDb()); }

export async function GET() {
  return NextResponse.json(getRepo().findAll());
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  if (!body.name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const agent = getRepo().create({
    name: body.name, role: body.role || "",
    systemPrompt: body.systemPrompt || "", llmConfig: body.llmConfig || {},
    tools: body.tools,
  });
  return NextResponse.json(agent, { status: 201 });
}
