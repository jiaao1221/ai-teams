import { describe, it, expect } from "vitest";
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
});

import { OpenAIProvider } from "@/lib/llm/openai";

describe("OpenAIProvider", () => {
  it("has correct name", () => {
    const provider = new OpenAIProvider("fake-key");
    expect(provider.name).toBe("openai");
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
