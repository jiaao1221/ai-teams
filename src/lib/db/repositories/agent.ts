import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { agents } from "../schema";

interface CreateAgentInput {
  name: string;
  role: string;
  systemPrompt: string;
  llmConfig: Record<string, unknown>;
  tools?: unknown[];
}

export class AgentRepository {
  constructor(private db: DB) {}

  create(input: CreateAgentInput) {
    const id = uuid();
    this.db.insert(agents).values({
      id,
      name: input.name,
      role: input.role,
      systemPrompt: input.systemPrompt,
      tools: input.tools || [],
      llmConfig: input.llmConfig,
      status: "idle",
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(agents).where(eq(agents.id, id)).get();
  }

  findAll() {
    return this.db.select().from(agents).all();
  }

  updateStatus(id: string, status: "idle" | "running" | "waiting" | "error", processId?: number | null) {
    this.db.update(agents)
      .set({ status, processId: processId ?? null })
      .where(eq(agents.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(agents).where(eq(agents.id, id)).run();
  }

  findByName(name: string) {
    return this.db.select().from(agents).where(eq(agents.name, name)).get();
  }

  findByRole(role: string) {
    return this.db.select().from(agents).where(eq(agents.role, role)).all();
  }

  findOrCreateBrainstormAgent(llmConfig: Record<string, unknown>) {
    const existing = this.findByName("brainstorm-agent");
    if (existing) return existing;
    return this.create({
      name: "brainstorm-agent",
      role: "brainstormer",
      systemPrompt: "You are a brainstorming assistant that helps explore ideas and requirements.",
      llmConfig,
    });
  }
}
