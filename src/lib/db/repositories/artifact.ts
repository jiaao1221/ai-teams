import { eq, and, desc } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { artifacts } from "../schema";

interface CreateArtifactInput {
  projectId: string;
  type: "spec" | "plan" | "code" | "test" | "review" | "report" | "ui_design";
  name: string;
  content?: string;
  contentRef?: string;
  producedBy?: string;
}

export class ArtifactRepository {
  constructor(private db: DB) {}

  create(input: CreateArtifactInput) {
    const id = uuid();
    const now = new Date().toISOString();
    this.db.insert(artifacts).values({
      id,
      projectId: input.projectId,
      type: input.type,
      name: input.name,
      content: input.content || "",
      contentRef: input.contentRef || null,
      producedBy: input.producedBy || null,
      version: 1,
      createdAt: now,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(artifacts).where(eq(artifacts.id, id)).get();
  }

  findByProject(projectId: string) {
    return this.db.select().from(artifacts).where(eq(artifacts.projectId, projectId)).all();
  }

  findByProjectAndType(projectId: string, type: "spec" | "plan" | "code" | "test" | "review" | "report" | "ui_design") {
    return this.db.select().from(artifacts)
      .where(and(eq(artifacts.projectId, projectId), eq(artifacts.type, type))).all();
  }

  updateContent(id: string, content: string) {
    const current = this.findById(id);
    if (!current) throw new Error(`Artifact ${id} not found`);
    this.db.update(artifacts)
      .set({ content, version: current.version + 1 })
      .where(eq(artifacts.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(artifacts).where(eq(artifacts.id, id)).run();
  }

  deleteByProject(projectId: string) {
    this.db.delete(artifacts).where(eq(artifacts.projectId, projectId)).run();
  }

  findLatestByProjectAndType(projectId: string, type: "spec" | "plan" | "code" | "test" | "review" | "report") {
    return this.db.select().from(artifacts)
      .where(and(eq(artifacts.projectId, projectId), eq(artifacts.type, type)))
      .orderBy(desc(artifacts.createdAt))
      .get();
  }
}
