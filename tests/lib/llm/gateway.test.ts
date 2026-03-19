import { describe, it, expect } from "vitest";
import { LLMGateway } from "@/lib/llm/gateway";
import { LLMProvider, ProviderName } from "@/lib/llm/types";

describe("LLMGateway", () => {
  it("throws on unsupported provider", () => {
    const gw = new LLMGateway({});
    expect(() => gw.getProvider("unknown" as ProviderName)).toThrow("Unsupported provider");
  });

  it("registers and retrieves a provider", () => {
    const mockProvider: LLMProvider = {
      name: "mock",
      chat: async () => ({ content: "hi", tokenUsage: { input: 1, output: 1 }, finishReason: "stop" }),
    };
    const gw = new LLMGateway({});
    gw.registerProvider("custom" as ProviderName, mockProvider);
    expect(gw.getProvider("custom" as ProviderName)).toBe(mockProvider);
  });
});
