import { GoogleGenerativeAI } from "@google/generative-ai";
import { LLMProvider, ChatRequest, ChatResponse } from "./types";

export class GoogleProvider implements LLMProvider {
  name = "google";
  private client: GoogleGenerativeAI;

  constructor(apiKey: string) {
    this.client = new GoogleGenerativeAI(apiKey);
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const model = this.client.getGenerativeModel({ model: request.model || "gemini-pro" });
    const history = request.messages
      .filter(m => m.role !== "system")
      .map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const systemMsg = request.messages.find(m => m.role === "system");
    const chat = model.startChat({
      history: history.slice(0, -1) as Parameters<typeof model.startChat>[0] extends { history?: infer H } ? H : never,
      systemInstruction: systemMsg ? { role: "user" as const, parts: [{ text: systemMsg.content }] } : undefined,
    });

    const lastMsg = request.messages[request.messages.length - 1];
    const result = await chat.sendMessage(lastMsg.content);
    const text = result.response.text();

    return {
      content: text,
      tokenUsage: {
        input: result.response.usageMetadata?.promptTokenCount || 0,
        output: result.response.usageMetadata?.candidatesTokenCount || 0,
      },
      finishReason: "stop",
    };
  }
}
