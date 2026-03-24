import Anthropic from "@anthropic-ai/sdk";
import { LLMProvider, ChatRequest, ChatResponse, ChatMessage, ToolCall } from "./types";

export function getAnthropicApiKey(): string | undefined {
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN;
}

export function createAnthropicProvider(apiKey: string): LLMProvider {
  return new AnthropicProvider(apiKey);
}

export class AnthropicProvider implements LLMProvider {
  name = "anthropic";
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({
      apiKey,
      baseURL: process.env.ANTHROPIC_BASE_URL || undefined,
    });
  }

  formatMessages(messages: ChatMessage[]): {
    system: string | undefined;
    messages: Array<{ role: "user" | "assistant"; content: string }>;
  } {
    const system = messages.find(m => m.role === "system")?.content;
    const filtered = messages
      .filter(m => m.role !== "system")
      .map(m => ({ role: m.role as "user" | "assistant", content: m.content }));
    return { system, messages: filtered };
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const { system, messages } = this.formatMessages(request.messages);
    const response = await this.client.messages.create({
      model: request.model || process.env.ANTHROPIC_MODEL || "kimi-k2.5",
      max_tokens: request.maxTokens || 4096,
      temperature: request.temperature,
      system,
      messages,
      tools: request.tools?.map(t => ({
        name: t.name,
        description: t.description,
        input_schema: {
          type: "object" as const,
          ...t.parameters,
        },
      })),
    });

    const content = response.content
      .filter(b => b.type === "text")
      .map(b => (b as { type: "text"; text: string }).text)
      .join("");

    const toolCalls: ToolCall[] = response.content
      .filter(b => b.type === "tool_use")
      .map(b => {
        const tu = b as { type: "tool_use"; id: string; name: string; input: Record<string, unknown> };
        return { id: tu.id, name: tu.name, arguments: tu.input };
      });

    return {
      content,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      tokenUsage: {
        input: response.usage.input_tokens,
        output: response.usage.output_tokens,
      },
      finishReason: response.stop_reason === "tool_use" ? "tool_calls" : "stop",
    };
  }
}
