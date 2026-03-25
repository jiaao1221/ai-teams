import { createAnthropicProvider, getAnthropicApiKey } from "@/lib/llm/anthropic";
import type { LLMProvider, ProviderName } from "@/lib/llm/types";
import { GateEvaluator } from "@/lib/orchestrator/gate-evaluator";
import type { GateEvaluatorLike } from "@/lib/orchestrator/runner";

interface GateEvaluatorConfig {
  apiKey?: string;
  provider?: ProviderName | string;
  model?: string;
  projectId: string;
}

function createProvider(provider: string | undefined, apiKey: string): LLMProvider {
  switch (provider) {
    case undefined:
    case "anthropic":
      return createAnthropicProvider(apiKey);
    default:
      throw new Error(`Unsupported gate evaluator provider: ${provider}`);
  }
}

export function createGateEvaluator(config: GateEvaluatorConfig): GateEvaluatorLike {
  const apiKey = config.apiKey || getAnthropicApiKey();
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN not set");
  }

  const provider = createProvider(config.provider, apiKey);
  return new GateEvaluator(
    provider,
    config.model || process.env.ANTHROPIC_MODEL || "kimi-k2.5",
    null,
    config.projectId,
  );
}
