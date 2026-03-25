import { DB } from "@/lib/db";
import { MessageRepository } from "@/lib/db/repositories/message";
import { AgentRepository } from "@/lib/db/repositories/agent";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { EventRepository } from "@/lib/db/repositories/event";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { LLMProvider, ChatMessage } from "@/lib/llm/types";
import { DESIGN_DOC_TEMPLATE } from "@/lib/shared/doc-templates";

const BRAINSTORM_SYSTEM_PROMPT = `你是一个专业的产品需求分析助手。你的任务是通过提问澄清用户需求，收集足够的信息来生成一份完整的设计文档。

工作流程：
1. 首先了解用户想要构建什么产品
2. 询问关键功能需求、目标用户、技术栈偏好
3. 澄清约束条件和优先级
4. 当收集到足够信息后，你可以在回复的**最后一行**添加标记：[READY_TO_GENERATE]

重要提示：
- 只有当用户明确表示"可以生成了"、"信息足够了"或你确认已收集到完整需求时，才添加 [READY_TO_GENERATE] 标记
- 标记必须单独放在最后一行
- 如果信息不足，继续提问，不要添加标记`;

const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || "kimi-k2.5";

export interface SendMessageInput {
  workflowId: string;
  message: string;
  apiKey?: string;
}

export interface ConversationResult {
  messages: Array<{ role: string; content: string }>;
  readyToGenerate: boolean;
}

export interface SendMessageResult {
  reply: string;
  readyToGenerate: boolean;
}

function buildConversation(
  systemPrompt: string,
  msgs: Array<{ role: string; content: string }>
): ChatMessage[] {
  const result: ChatMessage[] = [{ role: "system", content: systemPrompt }];
  for (const m of msgs) {
    if (m.role === "user" || m.role === "assistant") {
      result.push({ role: m.role as "user" | "assistant", content: m.content });
    }
  }
  return result;
}

export class BrainstormChatService {
  private messages: MessageRepository;
  private agents: AgentRepository;
  private runs: WorkflowRunRepository;
  private events: EventRepository;
  private workflows: WorkflowRepository;

  constructor(
    private db: DB,
    private providerFactory: (apiKey?: string) => LLMProvider
  ) {
    this.messages = new MessageRepository(db);
    this.agents = new AgentRepository(db);
    this.runs = new WorkflowRunRepository(db);
    this.events = new EventRepository(db);
    this.workflows = new WorkflowRepository(db);
  }

  async sendMessage({ workflowId, message, apiKey }: SendMessageInput): Promise<SendMessageResult> {
    const run = this.runs.findLatestByWorkflow(workflowId);
    if (!run) throw new Error(`No run found for workflow ${workflowId}`);

    const llmConfig: Record<string, unknown> = { model: DEFAULT_MODEL };
    const brainstormAgent = this.agents.findOrCreateBrainstormAgent(llmConfig);

    this.messages.append({
      agentId: brainstormAgent.id,
      runId: run.id,
      role: "user",
      content: message,
      tokenCount: 0,
    });

    const history = this.messages.findByRun(run.id);
    const response = await this.providerFactory(apiKey).chat({
      model: DEFAULT_MODEL,
      temperature: 0.7,
      maxTokens: 4096,
      messages: buildConversation(BRAINSTORM_SYSTEM_PROMPT, history),
    });

    const readyToGenerate = response.content.includes("[READY_TO_GENERATE]");
    const cleanReply = response.content.replace(/\s*\[READY_TO_GENERATE\]\s*/g, "").trim();

    this.messages.append({
      agentId: brainstormAgent.id,
      runId: run.id,
      role: "assistant",
      content: cleanReply,
      tokenCount: response.tokenUsage.output,
    });

    if (readyToGenerate) {
      this.events.append({
        workflowId,
        runId: run.id,
        type: "brainstorm_ready_to_generate",
        payload: { ready: true },
      });
    }

    return { reply: cleanReply, readyToGenerate };
  }

  getConversation(workflowId: string): ConversationResult {
    const run = this.runs.findLatestByWorkflow(workflowId);
    if (!run) return { messages: [], readyToGenerate: false };

    const msgs = this.messages.findByRun(run.id);
    const events = this.events.findByRun(run.id);
    const readyToGenerate = events.some((e) => e.type === "brainstorm_ready_to_generate");

    return {
      messages: msgs.map((m) => ({ role: m.role, content: m.content })),
      readyToGenerate,
    };
  }

  async setReadyToGenerate(workflowId: string): Promise<void> {
    const run = this.runs.findLatestByWorkflow(workflowId);
    if (!run) throw new Error(`No run found for workflow ${workflowId}`);

    this.events.append({
      workflowId,
      runId: run.id,
      type: "brainstorm_ready_to_generate",
      payload: { ready: true, manual: true },
    });
  }

  async generateSpec(workflowId: string) {
    const run = this.runs.findLatestByWorkflow(workflowId);
    if (!run) throw new Error(`No run found for workflow ${workflowId}`);

    const workflow = this.workflows.findById(workflowId);
    if (!workflow) throw new Error(`Workflow ${workflowId} not found`);

    const history = this.messages.findByRun(run.id);
    const conversationContext = history
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n\n");

    const prompt: ChatMessage[] = [
      {
        role: "system",
        content: `You are a technical writer. Generate a comprehensive design document using the following template:\n\n${DESIGN_DOC_TEMPLATE}`,
      },
      {
        role: "user",
        content: `Based on the following brainstorming conversation, generate a complete design document:\n\n${conversationContext}`,
      },
    ];

    const response = await this.providerFactory().chat({
      model: DEFAULT_MODEL,
      temperature: 0.3,
      maxTokens: 8192,
      messages: prompt,
    });

    return {
      content: response.content,
      runId: run.id,
    };
  }
}
