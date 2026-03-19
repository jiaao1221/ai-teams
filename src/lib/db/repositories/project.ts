import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { projects } from "../schema";

interface CreateProjectInput {
  name: string;
  description: string;
}

interface UpdateProjectInput {
  name?: string;
  description?: string;
  phase?: "discovery" | "brainstorming" | "planning" | "detailed_design" | "implementing" | "security_audit" | "finishing" | "delivery" | "operations" | "iteration";
  workflowId?: string;
  sandboxId?: string | null;
  config?: Record<string, unknown>;
}

export class ProjectRepository {
  constructor(private db: DB) {}

  create(input: CreateProjectInput) {
    const now = new Date().toISOString();
    const id = uuid();
    this.db.insert(projects).values({
      id,
      name: input.name,
      description: input.description,
      phase: "brainstorming",
      config: {},
      createdAt: now,
      updatedAt: now,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(projects).where(eq(projects.id, id)).get();
  }

  findAll() {
    return this.db.select().from(projects).all();
  }

  update(id: string, input: UpdateProjectInput) {
    const now = new Date().toISOString();
    this.db.update(projects)
      .set({ ...input, updatedAt: now })
      .where(eq(projects.id, id))
      .run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(projects).where(eq(projects.id, id)).run();
  }
}
