import { LLMProvider, ProviderName, ChatRequest, ChatResponse } from "./types";

export class LLMGateway {
  private providers = new Map<string, LLMProvider>();

  constructor(private apiKeys: Record<string, string>) {}

  registerProvider(name: ProviderName, provider: LLMProvider) {
    this.providers.set(name, provider);
  }

  getProvider(name: ProviderName): LLMProvider {
    const provider = this.providers.get(name);
    if (!provider) throw new Error(`Unsupported provider: ${name}`);
    return provider;
  }

  async chat(provider: ProviderName, request: ChatRequest): Promise<ChatResponse> {
    return this.getProvider(provider).chat(request);
  }

  getApiKey(provider: ProviderName): string | undefined {
    return this.apiKeys[provider];
  }
}
