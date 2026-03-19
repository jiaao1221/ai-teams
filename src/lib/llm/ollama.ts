import { LLMProvider, ChatRequest, ChatResponse } from "./types";

export class OllamaProvider implements LLMProvider {
  name = "ollama";

  constructor(private baseUrl: string = "http://localhost:11434") {}

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: request.model || "llama3",
        messages: request.messages.map(m => ({ role: m.role, content: m.content })),
        stream: false,
        options: {
          temperature: request.temperature,
          num_predict: request.maxTokens,
        },
      }),
    });

    const data = await response.json();
    return {
      content: data.message?.content || "",
      tokenUsage: {
        input: data.prompt_eval_count || 0,
        output: data.eval_count || 0,
      },
      finishReason: "stop",
    };
  }
}
