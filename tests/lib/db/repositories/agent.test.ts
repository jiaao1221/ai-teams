import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { AgentRepository } from "@/lib/db/repositories/agent";
import { DB } from "@/lib/db";

describe("AgentRepository", () => {
  let db: DB;
  let repo: AgentRepository;

  beforeEach(() => {
    db = createTestDb();
    repo = new AgentRepository(db);
  });

  it("creates and retrieves an agent", () => {
    const agent = repo.create({
      name: "工程师",
      role: "编写代码",
      systemPrompt: "You are a software engineer.",
      llmConfig: { provider: "anthropic", model: "claude-sonnet-4-6", temperature: 0.7, maxTokens: 4096 },
    });
    expect(agent.name).toBe("工程师");
    const found = repo.findById(agent.id);
    expect(found).toEqual(agent);
  });

  it("updates agent status", () => {
    const agent = repo.create({ name: "A", role: "", systemPrompt: "", llmConfig: {} });
    const updated = repo.updateStatus(agent.id, "running", 12345);
    expect(updated.status).toBe("running");
    expect(updated.processId).toBe(12345);
  });

  it("lists all agents", () => {
    repo.create({ name: "A1", role: "", systemPrompt: "", llmConfig: {} });
    repo.create({ name: "A2", role: "", systemPrompt: "", llmConfig: {} });
    expect(repo.findAll()).toHaveLength(2);
  });

  it("deletes an agent", () => {
    const agent = repo.create({ name: "A", role: "", systemPrompt: "", llmConfig: {} });
    repo.delete(agent.id);
    expect(repo.findById(agent.id)).toBeUndefined();
  });

  it("finds an agent by name", () => {
    repo.create({ name: "brainstorm-agent", role: "brainstormer", systemPrompt: "", llmConfig: {} });
    const found = repo.findByName("brainstorm-agent");
    expect(found?.name).toBe("brainstorm-agent");
  });

  it("findOrCreateBrainstormAgent returns existing agent on second call", () => {
    const llmConfig = { provider: "anthropic", model: "claude-sonnet-4-6" };
    const first = repo.findOrCreateBrainstormAgent(llmConfig);
    const second = repo.findOrCreateBrainstormAgent(llmConfig);
    expect(first.id).toBe(second.id);
    expect(repo.findAll()).toHaveLength(1);
  });
});
