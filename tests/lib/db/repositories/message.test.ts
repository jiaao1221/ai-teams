import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { AgentRepository } from "@/lib/db/repositories/agent";
import { MessageRepository } from "@/lib/db/repositories/message";
import { DB } from "@/lib/db";

describe("MessageRepository", () => {
  let db: DB;
  let repo: MessageRepository;
  let agentId: string;
  let runId: string;

  beforeEach(() => {
    db = createTestDb();
    const pRepo = new ProjectRepository(db);
    const wRepo = new WorkflowRepository(db);
    const rRepo = new WorkflowRunRepository(db);
    const aRepo = new AgentRepository(db);
    const p = pRepo.create({ name: "P", description: "" });
    const w = wRepo.create({ projectId: p.id });
    const r = rRepo.create({ projectId: p.id, workflowId: w.id });
    const a = aRepo.create({ name: "A", role: "", systemPrompt: "", llmConfig: {} });
    agentId = a.id;
    runId = r.id;
    repo = new MessageRepository(db);
  });

  it("appends and retrieves messages", () => {
    repo.append({ agentId, runId, role: "user", content: "Hello", tokenCount: 5 });
    repo.append({ agentId, runId, role: "assistant", content: "Hi", tokenCount: 3 });
    const msgs = repo.findByAgentAndRun(agentId, runId);
    expect(msgs).toHaveLength(2);
    expect(msgs[0].role).toBe("user");
  });

  it("counts total tokens", () => {
    repo.append({ agentId, runId, role: "user", content: "A", tokenCount: 100 });
    repo.append({ agentId, runId, role: "assistant", content: "B", tokenCount: 200 });
    expect(repo.totalTokens(agentId, runId)).toBe(300);
  });

  it("finds messages by run regardless of agent", () => {
    repo.append({ agentId, runId, role: "user", content: "hello", tokenCount: 1 });
    expect(repo.findByRun(runId)).toHaveLength(1);
  });
});
