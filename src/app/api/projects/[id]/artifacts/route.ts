import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = new ArtifactRepository(getDb());
  const artifacts = repo.findByProject(id);
  // Strip content to keep polling lightweight
  const summary = artifacts.map(({ content, ...rest }) => rest);
  return NextResponse.json(summary);
}
