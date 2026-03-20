import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { GateRepository } from "@/lib/db/repositories/gate";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const gateRepo = new GateRepository(db);
  const gates = gateRepo.findByWorkflow(id);
  return NextResponse.json(gates.map(g => ({
    ...g,
    evalResult: g.evalResult ? JSON.parse(g.evalResult as string) : null,
  })));
}
