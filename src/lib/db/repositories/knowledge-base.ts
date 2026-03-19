import { eq, and, like, or } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { knowledgeBase } from "../schema";

interface CreateKBInput {
  projectId: string;
  category: "design_doc" | "api_contract" | "code_convention" | "adr" | "project_memory";
  title: string;
  content: string;
  tags?: string[];
  producedBy: string | null;
}

export class KnowledgeBaseRepository {
  constructor(private db: DB) {}

  create(input: CreateKBInput) {
    const id = uuid();
    const now = new Date().toISOString();
    this.db.insert(knowledgeBase).values({
      id,
      projectId: input.projectId,
      category: input.category,
      title: input.title,
      content: input.content,
      tags: input.tags ?? [],
      producedBy: input.producedBy,
      version: 1,
      createdAt: now,
      updatedAt: now,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(knowledgeBase).where(eq(knowledgeBase.id, id)).get();
  }

  findByProject(projectId: string) {
    return this.db.select().from(knowledgeBase).where(eq(knowledgeBase.projectId, projectId)).all();
  }

  findByCategory(projectId: string, category: string) {
    return this.db.select().from(knowledgeBase)
      .where(and(eq(knowledgeBase.projectId, projectId), eq(knowledgeBase.category, category as CreateKBInput["category"])))
      .all();
  }

  search(projectId: string, query: string) {
    const pattern = `%${query}%`;
    return this.db.select().from(knowledgeBase)
      .where(and(
        eq(knowledgeBase.projectId, projectId),
        or(like(knowledgeBase.title, pattern), like(knowledgeBase.content, pattern))
      ))
      .all();
  }

  update(id: string, patch: Partial<Pick<CreateKBInput, "title" | "content" | "tags">>) {
    const current = this.findById(id);
    if (!current) throw new Error(`KnowledgeBase entry ${id} not found`);
    this.db.update(knowledgeBase)
      .set({ ...patch, version: current.version + 1, updatedAt: new Date().toISOString() })
      .where(eq(knowledgeBase.id, id)).run();
    return this.findById(id)!;
  }

  updateContent(id: string, content: string) {
    const entry = this.findById(id);
    if (!entry) throw new Error(`KB entry ${id} not found`);
    this.db.update(knowledgeBase).set({
      content,
      version: entry.version + 1,
      updatedAt: new Date().toISOString(),
    }).where(eq(knowledgeBase.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(knowledgeBase).where(eq(knowledgeBase.id, id)).run();
  }

  deleteByProject(projectId: string) {
    this.db.delete(knowledgeBase).where(eq(knowledgeBase.projectId, projectId)).run();
  }
}
