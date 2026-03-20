import { eq, and, sql } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { messages } from "../schema";

interface AppendMessageInput {
  agentId: string;
  runId: string;
  role: "system" | "assistant" | "user" | "tool";
  content: string;
  toolCalls?: unknown[];
  tokenCount: number;
}

export class MessageRepository {
  constructor(private db: DB) {}

  append(input: AppendMessageInput) {
    const id = uuid();
    this.db.insert(messages).values({
      id,
      agentId: input.agentId,
      runId: input.runId,
      role: input.role,
      content: input.content,
      toolCalls: input.toolCalls || null,
      tokenCount: input.tokenCount,
      createdAt: new Date().toISOString(),
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(messages).where(eq(messages.id, id)).get();
  }

  findByAgentAndRun(agentId: string, runId: string) {
    return this.db.select().from(messages)
      .where(and(eq(messages.agentId, agentId), eq(messages.runId, runId)))
      .all();
  }

  totalTokens(agentId: string, runId: string) {
    const result = this.db.select({ total: sql<number>`sum(${messages.tokenCount})` })
      .from(messages)
      .where(and(eq(messages.agentId, agentId), eq(messages.runId, runId)))
      .get();
    return result?.total || 0;
  }

  findByRun(runId: string) {
    return this.db.select().from(messages).where(eq(messages.runId, runId)).all();
  }
}
