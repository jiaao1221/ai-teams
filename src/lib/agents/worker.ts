import { readFileSync } from "fs";
import { join } from "path";
import { AgentIPCMessage, AgentConfig } from "./types";
import { AnthropicProvider, getAnthropicApiKey } from "../llm/anthropic";
import { ChatRequest, ChatMessage, ToolCall } from "../llm/types";
import { FileWriteTool } from "./tools/file-write";
import { FileReadTool } from "./tools/file-read";
import { ShellTool } from "./tools/shell";
import { AgentTool } from "./tools/index";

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

// Initialize tool registry
const tools: AgentTool[] = [new FileWriteTool(), new FileReadTool(), new ShellTool()];
const toolMap = new Map(tools.map((t) => [t.name, t]));

const MAX_TOOL_ITERATIONS = 50;

function sendMessage(msg: AgentIPCMessage) {
  if (process.send) {
    process.send({ ...msg, timestamp: new Date().toISOString() });
  }
}

async function executeTool(toolCall: ToolCall, workDir: string): Promise<string> {
  const tool = toolMap.get(toolCall.name);
  if (!tool) {
    return `Error: Tool '${toolCall.name}' not found`;
  }

  try {
    sendMessage({
      type: "task_progress",
      payload: { tool: toolCall.name, arguments: toolCall.arguments },
    });

    const result = await tool.execute(toolCall.arguments, workDir);

    sendMessage({
      type: "task_progress",
      payload: { tool: toolCall.name, status: "completed" },
    });

    return result;
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    sendMessage({
      type: "task_progress",
      payload: { tool: toolCall.name, status: "error", error },
    });
    return `Error executing ${toolCall.name}: ${error}`;
  }
}

async function handleTaskAssign(msg: AgentIPCMessage) {
  sendMessage({ type: "status_update", payload: { status: "running" } });

  try {
    const apiKey = getAnthropicApiKey();
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN not set");

    const provider = new AnthropicProvider(apiKey);
    const taskDescription = (msg.payload.description as string) || "Complete the assigned task.";
    const context = (msg.payload.context as string) || "";
    const workDir = (msg.payload.workDir as string) || process.cwd();

    // Build initial messages
    const messages: ChatMessage[] = [
      ...(config.systemPrompt ? [{ role: "system" as const, content: config.systemPrompt }] : []),
      {
        role: "user",
        content: context
          ? `Context from previous phase:\n${context}\n\nTask: ${taskDescription}`
          : taskDescription,
      },
    ];

    // Multi-turn tool calling loop
    let iteration = 0;
    let finalContent = "";

    while (iteration < MAX_TOOL_ITERATIONS) {
      iteration++;

      const request: ChatRequest = {
        messages,
        model: config.llmConfig?.model || process.env.ANTHROPIC_MODEL || "kimi-k2.5",
        temperature: config.llmConfig?.temperature ?? 0.7,
        maxTokens: config.llmConfig?.maxTokens || 4096,
        tools: tools.map((t) => t.definition),
      };

      const response = await provider.chat(request);

      // If no tool calls, we're done
      if (!response.toolCalls || response.toolCalls.length === 0) {
        finalContent = response.content;
        break;
      }

      // Add assistant message with tool calls
      messages.push({
        role: "assistant",
        content: response.content || "",
      });

      // Execute each tool call and add tool responses
      for (const toolCall of response.toolCalls) {
        const toolResult = await executeTool(toolCall, workDir);

        messages.push({
          role: "tool",
          content: toolResult,
          toolCallId: toolCall.id,
        });
      }
    }

    if (iteration >= MAX_TOOL_ITERATIONS) {
      console.warn("[Worker] Max tool iterations reached");
    }

    sendMessage({
      type: "task_complete",
      payload: {
        taskId: msg.payload.taskId,
        result: finalContent,
        iterations: iteration,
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
