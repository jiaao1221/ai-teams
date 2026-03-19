import { readFileSync } from "fs";
import { join } from "path";
import { AgentIPCMessage, AgentConfig } from "./types";
import { AnthropicProvider } from "../llm/anthropic";
import { ChatRequest } from "../llm/types";

// Worker runs as a child process via tsx — load .env.local since Next.js env isn't inherited
try {
  const envContent = readFileSync(join(process.cwd(), ".env.local"), "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (value && !process.env[key]) process.env[key] = value;
  }
} catch {}

const config: AgentConfig = JSON.parse(process.env.AGENT_CONFIG || "{}");

function sendMessage(msg: AgentIPCMessage) {
  if (process.send) {
    process.send({ ...msg, timestamp: new Date().toISOString() });
  }
}

async function handleTaskAssign(msg: AgentIPCMessage) {
  sendMessage({ type: "status_update", payload: { status: "running" } });

  try {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

    const provider = new AnthropicProvider(apiKey);
    const taskDescription = (msg.payload.description as string) || "Complete the assigned task.";
    const context = (msg.payload.context as string) || "";

    const request: ChatRequest = {
      messages: [
        ...(config.systemPrompt ? [{ role: "system" as const, content: config.systemPrompt }] : []),
        { role: "user" as const, content: context ? `Context from previous phase:\n${context}\n\nTask: ${taskDescription}` : taskDescription },
      ],
      model: config.llmConfig?.model || "claude-sonnet-4-6",
      temperature: config.llmConfig?.temperature ?? 0.7,
      maxTokens: config.llmConfig?.maxTokens || 4096,
    };

    const response = await provider.chat(request);

    sendMessage({
      type: "task_complete",
      payload: {
        taskId: msg.payload.taskId,
        result: response.content,
        tokenUsage: response.tokenUsage,
      },
    });
  } catch (err) {
    sendMessage({
      type: "task_error",
      payload: {
        taskId: msg.payload.taskId,
        error: err instanceof Error ? err.message : String(err),
      },
    });
  }

  sendMessage({ type: "status_update", payload: { status: "idle" } });
}

process.on("message", async (msg: AgentIPCMessage) => {
  switch (msg.type) {
    case "task_assign":
      await handleTaskAssign(msg);
      break;
    case "shutdown":
      sendMessage({ type: "status_update", payload: { status: "idle" } });
      process.exit(0);
      break;
  }
});

sendMessage({ type: "status_update", payload: { status: "idle" } });
