import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";

function getRepo() { return new ProjectRepository(getDb()); }

export async function GET() {
  const projects = getRepo().findAll();
  return NextResponse.json(projects);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  if (!body.name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const db = getDb();
  const project = new ProjectRepository(db).create({ name: body.name, description: body.description || "" });

  // Auto-create a workflow for the project
  const workflow = new WorkflowRepository(db).create({ projectId: project.id });
  const updatedProject = new ProjectRepository(db).update(project.id, { workflowId: workflow.id });

  return NextResponse.json(updatedProject, { status: 201 });
}
