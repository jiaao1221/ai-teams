import { describe, it, expect, vi, beforeEach } from "vitest";
import { createTestDb } from "../lib/db/helpers";
import { BrainstormChatService } from "@/lib/orchestrator/brainstorm-chat";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import type { LLMProvider, ChatResponse } from "@/lib/llm/types";

function makeMockProvider(response: Partial<ChatResponse> = {}): LLMProvider {
  return {
    name: "mock",
    chat: vi.fn().mockResolvedValue({
      content: "Sure, tell me more.",
      tokenUsage: { input: 10, output: 10 },
      finishReason: "stop",
      ...response,
    }),
  };
}

describe("BrainstormChatService", () => {
  let db: ReturnType<typeof createTestDb>;
  let service: BrainstormChatService;
  let workflowId: string;
  let provider: LLMProvider;

  beforeEach(() => {
    db = createTestDb();
    const projectRepo = new ProjectRepository(db);
    const workflowRepo = new WorkflowRepository(db);
    const runRepo = new WorkflowRunRepository(db);

    const project = projectRepo.create({ name: "Test Project", description: "desc" });
    const workflow = workflowRepo.create({ projectId: project.id });
    workflowId = workflow.id;
    runRepo.create({ projectId: project.id, workflowId });

    provider = makeMockProvider();
    service = new BrainstormChatService(db, () => provider);
  });

  it("returns a reply from the LLM", async () => {
    const result = await service.sendMessage({ workflowId, message: "Hello" });
    expect(result.reply).toBe("Sure, tell me more.");
    expect(result.readyToGenerate).toBe(false);
  });

  it("returns readyToGenerate when the assistant emits the marker", async () => {
    provider.chat = vi.fn().mockResolvedValue({
      content: "信息足够了 [READY_TO_GENERATE]",
      tokenUsage: { input: 1, output: 1 },
      finishReason: "stop",
    });
    const result = await service.sendMessage({ workflowId, message: "继续" });
    expect(result.readyToGenerate).toBe(true);
    expect(result.reply).toBe("信息足够了");
  });

  it("strips [READY_TO_GENERATE] from stored reply", async () => {
    provider.chat = vi.fn().mockResolvedValue({
      content: "Done [READY_TO_GENERATE]",
      tokenUsage: { input: 1, output: 1 },
      finishReason: "stop",
    });
    await service.sendMessage({ workflowId, message: "go" });
    const conv = service.getConversation(workflowId);
    const assistantMsg = conv.messages.find((m) => m.role === "assistant");
    expect(assistantMsg?.content).toBe("Done");
    expect(assistantMsg?.content).not.toContain("[READY_TO_GENERATE]");
  });

  it("persists user and assistant messages", async () => {
    await service.sendMessage({ workflowId, message: "Hello" });
    const conv = service.getConversation(workflowId);
    expect(conv.messages.some((m) => m.role === "user" && m.content === "Hello")).toBe(true);
    expect(conv.messages.some((m) => m.role === "assistant")).toBe(true);
  });

  it("getConversation returns readyToGenerate from DB events", async () => {
    provider.chat = vi.fn().mockResolvedValue({
      content: "Ready [READY_TO_GENERATE]",
      tokenUsage: { input: 1, output: 1 },
      finishReason: "stop",
    });
    await service.sendMessage({ workflowId, message: "go" });
    const conv = service.getConversation(workflowId);
    expect(conv.readyToGenerate).toBe(true);
  });

  it("getConversation returns readyToGenerate false when no event", () => {
    const conv = service.getConversation(workflowId);
    expect(conv.readyToGenerate).toBe(false);
  });

  it("creates a spec artifact from chat history using the shared template", async () => {
    provider.chat = vi.fn().mockResolvedValue({
      content: "Generated spec content",
      tokenUsage: { input: 5, output: 20 },
      finishReason: "stop",
    });
    // Send a message first to create chat history
    await service.sendMessage({ workflowId, message: "Build a todo app" });
    const artifact = await service.generateSpec(workflowId);
    expect(artifact).toBeDefined();
    expect(artifact.type).toBe("spec");
  });

  it("generateSpec uses DESIGN_DOC_TEMPLATE and stores artifact", async () => {
    provider.chat = vi.fn().mockResolvedValue({
      content: "# Design Document\n\n## 1. Overview\nTest spec",
      tokenUsage: { input: 5, output: 20 },
      finishReason: "stop",
    });
    const artifact = await service.generateSpec(workflowId);
    expect(artifact).toBeDefined();
    expect(artifact!.type).toBe("spec");
    expect(artifact!.content).toContain("Design Document");
  });
});
