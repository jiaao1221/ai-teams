export type AgentStatus = "idle" | "running" | "waiting" | "error";

export type AgentIPCMessageType =
  | "task_assign"
  | "task_progress"
  | "task_complete"
  | "task_error"
  | "tool_request"
  | "tool_response"
  | "llm_request"
  | "llm_response"
  | "status_update"
  | "shutdown"
  | "direct_message";

export interface AgentIPCMessage {
  type: AgentIPCMessageType;
  payload: Record<string, unknown>;
  timestamp?: string;
  targetAgentId?: string;
}

export interface AgentConfig {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  tools: string[];
  llmConfig: {
    provider: string;
    model: string;
    temperature: number;
    maxTokens: number;
  };
  workDir?: string;
}
