import { describe, it, expect } from "vitest";
import { LLMGateway } from "@/lib/llm/gateway";

describe("LLMGateway", () => {
  it("throws on unsupported provider", () => {
    const gw = new LLMGateway({});
    expect(() => gw.getProvider("unknown" as any)).toThrow("Unsupported provider");
  });

  it("registers and retrieves a provider", () => {
    const mockProvider = {
      name: "mock",
      chat: async () => ({ content: "hi", tokenUsage: { input: 1, output: 1 } }),
    };
    const gw = new LLMGateway({});
    gw.registerProvider("mock" as any, mockProvider as any);
    expect(gw.getProvider("mock" as any)).toBe(mockProvider);
  });
});
