import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProjectRepository } from "@/lib/db/repositories/project";

function getRepo() { return new ProjectRepository(getDb()); }

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = getRepo().findById(id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(project);
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json();
  const project = getRepo().update(id, body);
  return NextResponse.json(project);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  getRepo().delete(id);
  return NextResponse.json({ ok: true });
}
