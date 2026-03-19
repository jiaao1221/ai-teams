# AI Teams Phase 2: LLM Gateway 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现多模型 LLM Gateway，统一接口支持 Claude、GPT、Gemini、Ollama，包含流式响应和 Token 计量。

**Architecture:** 适配器模式，`LLMGateway` 统一入口，每个 provider 一个适配器实现 `LLMProvider` 接口。

**Tech Stack:** TypeScript, Anthropic SDK, OpenAI SDK, Google Generative AI SDK

---

## 文件结构

```
src/lib/llm/
├── gateway.ts          # 统一入口，路由到具体 provider
├── types.ts            # 共享类型定义
├── anthropic.ts        # Claude 适配器
├── openai.ts           # GPT 适配器
├── google.ts           # Gemini 适配器
└── ollama.ts           # 本地模型适配器
tests/lib/llm/
├── gateway.test.ts
└── providers.test.ts
```

---

### Task 1: LLM 类型定义 + Gateway 骨架

**Files:**
- Create: `src/lib/llm/types.ts`
- Create: `src/lib/llm/gateway.ts`
- Create: `tests/lib/llm/gateway.test.ts`

- [ ] **Step 1: 写测试**

Create: `tests/lib/llm/gateway.test.ts`

```typescript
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
```

- [ ] **Step 2: 运行测试验证失败**
- [ ] **Step 3: 实现类型和 Gateway**

Create: `src/lib/llm/types.ts`

```typescript
export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  model: string;
  temperature?: number;
  maxTokens?: number;
  tools?: ToolDefinition[];
  stream?: boolean;
}

export interface ChatResponse {
  content: string;
  toolCalls?: ToolCall[];
  tokenUsage: TokenUsage;
  finishReason: "stop" | "tool_calls" | "length" | "error";
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface TokenUsage {
  input: number;
  output: number;
}

export interface LLMProvider {
  name: string;
  chat(request: ChatRequest): Promise<ChatResponse>;
}

export type ProviderName = "anthropic" | "openai" | "google" | "ollama" | "custom";
```

Create: `src/lib/llm/gateway.ts`

```typescript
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
```

- [ ] **Step 4: 运行测试验证通过**
- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add LLM Gateway types and routing skeleton"
```

---

### Task 2: Anthropic (Claude) 适配器

**Files:**
- Create: `src/lib/llm/anthropic.ts`
- Create: `tests/lib/llm/providers.test.ts`

- [ ] **Step 1: 安装依赖**

```bash
npm install @anthropic-ai/sdk
```

- [ ] **Step 2: 写测试**

Create: `tests/lib/llm/providers.test.ts`

```typescript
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
});
```

- [ ] **Step 3: 运行测试验证失败**
- [ ] **Step 4: 实现**

Create: `src/lib/llm/anthropic.ts`

```typescript
import Anthropic from "@anthropic-ai/sdk";
import { LLMProvider, ChatRequest, ChatResponse, ChatMessage, ToolCall } from "./types";

export class AnthropicProvider implements LLMProvider {
  name = "anthropic";
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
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
      model: request.model || "claude-sonnet-4-6",
      max_tokens: request.maxTokens || 4096,
      temperature: request.temperature,
      system,
      messages,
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
```

- [ ] **Step 5: 运行测试验证通过**
- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: add Anthropic (Claude) LLM provider"
```

---

### Task 3: OpenAI (GPT) 适配器

**Files:**
- Create: `src/lib/llm/openai.ts`
- Modify: `tests/lib/llm/providers.test.ts`

- [ ] **Step 1: 安装依赖**

```bash
npm install openai
```

- [ ] **Step 2: 追加测试**

Append to `tests/lib/llm/providers.test.ts`:

```typescript
import { OpenAIProvider } from "@/lib/llm/openai";

describe("OpenAIProvider", () => {
  it("has correct name", () => {
    const provider = new OpenAIProvider("fake-key");
    expect(provider.name).toBe("openai");
  });
});
```

- [ ] **Step 3: 实现**

Create: `src/lib/llm/openai.ts`

```typescript
import OpenAI from "openai";
import { LLMProvider, ChatRequest, ChatResponse, ToolCall } from "./types";

export class OpenAIProvider implements LLMProvider {
  name = "openai";
  private client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey });
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const response = await this.client.chat.completions.create({
      model: request.model || "gpt-4o",
      messages: request.messages.map(m => ({
        role: m.role as "system" | "user" | "assistant",
        content: m.content,
      })),
      temperature: request.temperature,
      max_tokens: request.maxTokens,
    });

    const choice = response.choices[0];
    const toolCalls: ToolCall[] = (choice.message.tool_calls || []).map(tc => ({
      id: tc.id,
      name: tc.function.name,
      arguments: JSON.parse(tc.function.arguments),
    }));

    return {
      content: choice.message.content || "",
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      tokenUsage: {
        input: response.usage?.prompt_tokens || 0,
        output: response.usage?.completion_tokens || 0,
      },
      finishReason: choice.finish_reason === "tool_calls" ? "tool_calls" : "stop",
    };
  }
}
```

- [ ] **Step 4: 运行测试验证通过**
- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat: add OpenAI (GPT) LLM provider"
```

---

### Task 4: Google (Gemini) + Ollama 适配器

**Files:**
- Create: `src/lib/llm/google.ts`
- Create: `src/lib/llm/ollama.ts`
- Modify: `tests/lib/llm/providers.test.ts`

- [ ] **Step 1: 安装依赖**

```bash
npm install @google/generative-ai
```

- [ ] **Step 2: 追加测试**

```typescript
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
```

- [ ] **Step 3: 实现 Google 适配器**

Create: `src/lib/llm/google.ts`

```typescript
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
      history: history.slice(0, -1) as any,
      systemInstruction: systemMsg ? { role: "user", parts: [{ text: systemMsg.content }] } as any : undefined,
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
```

- [ ] **Step 4: 实现 Ollama 适配器**

Create: `src/lib/llm/ollama.ts`

```typescript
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
```

- [ ] **Step 5: 运行测试验证通过**
- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat: add Google (Gemini) and Ollama LLM providers"
```

---

### Task 5: Gateway 集成 + 全量验证

- [ ] **Step 1: 运行所有测试**

Run: `npx vitest run`
Expected: 所有测试通过

- [ ] **Step 2: 运行构建**

Run: `npm run build`
Expected: 构建成功

- [ ] **Step 3: 提交**

```bash
git add -A && git commit -m "chore: phase 2 complete — LLM Gateway"
```
