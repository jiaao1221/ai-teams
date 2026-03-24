import { describe, it, expect, vi } from "vitest";
import { AnthropicProvider } from "@/lib/llm/anthropic";

describe("AnthropicProvider", () => {
  it("has correct name", () => {
    const provider = new AnthropicProvider("fake-key");
    expect(provider.name).toBe("anthropic");
  });

  it("formats messages correctly", () => {
    const provider = new AnthropicProvider("fake-key");
    const formatted = provider.formatMessages([
      { role: "system", content: "You are helpful" },
      { role: "user", content: "Hello" },
    ]);
    expect(formatted.system).toBe("You are helpful");
    expect(formatted.messages).toHaveLength(1);
    expect(formatted.messages[0].role).toBe("user");
  });

  it("passes tools parameter to API call", async () => {
    const mockCreate = vi.fn().mockResolvedValue({
      content: [{ type: "text", text: "Hello" }],
      usage: { input_tokens: 10, output_tokens: 5 },
      stop_reason: "end_turn",
    });

    const provider = new AnthropicProvider("fake-key");
    (provider as any).client = { messages: { create: mockCreate } };

    await provider.chat({
      model: "claude-sonnet-4-6",
      messages: [{ role: "user", content: "Hello" }],
      tools: [
        {
          name: "get_weather",
          description: "Get weather information",
          parameters: { type: "object", properties: {} },
        },
      ],
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        tools: [
          {
            name: "get_weather",
            description: "Get weather information",
            input_schema: { type: "object", properties: {} },
          },
        ],
      })
    );
  });

  it("returns tool calls from response", async () => {
    const mockCreate = vi.fn().mockResolvedValue({
      content: [
        { type: "text", text: "I'll check the weather" },
        {
          type: "tool_use",
          id: "tool_123",
          name: "get_weather",
          input: { location: "Beijing" },
        },
      ],
      usage: { input_tokens: 20, output_tokens: 15 },
      stop_reason: "tool_use",
    });

    const provider = new AnthropicProvider("fake-key");
    (provider as any).client = { messages: { create: mockCreate } };

    const response = await provider.chat({
      model: "claude-sonnet-4-6",
      messages: [{ role: "user", content: "What's the weather?" }],
    });

    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls?.[0]).toEqual({
      id: "tool_123",
      name: "get_weather",
      arguments: { location: "Beijing" },
    });
    expect(response.finishReason).toBe("tool_calls");
  });
});

import { OpenAIProvider } from "@/lib/llm/openai";

describe("OpenAIProvider", () => {
  it("has correct name", () => {
    const provider = new OpenAIProvider("fake-key");
    expect(provider.name).toBe("openai");
  });

  it("passes tools parameter to API call", async () => {
    const mockCreate = vi.fn().mockResolvedValue({
      choices: [
        {
          message: { content: "Hello", tool_calls: [] },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });

    const provider = new OpenAIProvider("fake-key");
    (provider as any).client = { chat: { completions: { create: mockCreate } } };

    await provider.chat({
      model: "gpt-4o",
      messages: [{ role: "user", content: "Hello" }],
      tools: [
        {
          name: "get_weather",
          description: "Get weather information",
          parameters: { type: "object", properties: {} },
        },
      ],
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        tools: [
          {
            type: "function",
            function: {
              name: "get_weather",
              description: "Get weather information",
              parameters: { type: "object", properties: {} },
            },
          },
        ],
      })
    );
  });
});

import { GoogleProvider } from "@/lib/llm/google";
import { OllamaProvider } from "@/lib/llm/ollama";

describe("GoogleProvider", () => {
  it("has correct name", () => {
    const provider = new GoogleProvider("fake-key");
    expect(provider.name).toBe("google");
  });
});

describe("OllamaProvider", () => {
  it("has correct name", () => {
    const provider = new OllamaProvider("http://localhost:11434");
    expect(provider.name).toBe("ollama");
  });
});
