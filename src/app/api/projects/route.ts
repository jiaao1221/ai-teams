import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProjectRepository } from "@/lib/db/repositories/project";

function getRepo() { return new ProjectRepository(getDb()); }

export async function GET() {
  const projects = getRepo().findAll();
  return NextResponse.json(projects);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  if (!body.name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const project = getRepo().create({ name: body.name, description: body.description || "" });
  return NextResponse.json(project, { status: 201 });
}
