import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; artifactId: string }> },
) {
  const { id, artifactId } = await params;
  const repo = new ArtifactRepository(getDb());
  const artifact = repo.findById(artifactId);
  if (!artifact || artifact.projectId !== id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(artifact);
}
