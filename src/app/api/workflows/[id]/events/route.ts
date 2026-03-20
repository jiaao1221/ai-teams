import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { EventRepository } from "@/lib/db/repositories/event";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const events = new EventRepository(getDb()).findByWorkflow(id);
    return NextResponse.json(events);
  } catch (err) {
    console.error("[Events GET Error]", err);
    return NextResponse.json({ error: "获取事件失败" }, { status: 500 });
  }
}
