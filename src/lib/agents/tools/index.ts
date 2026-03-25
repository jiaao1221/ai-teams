import { ToolDefinition } from "@/lib/llm/types";

export interface AgentTool {
  name: string;
  definition: ToolDefinition;
  execute(args: Record<string, unknown>, workDir: string): Promise<string>;
}

// Re-export all tools
export { FileWriteTool } from "./file-write";
export { FileReadTool } from "./file-read";
export { ShellTool } from "./shell";

export class ToolRegistry {
  private tools = new Map<string, AgentTool>();

  register(tool: AgentTool) {
    this.tools.set(tool.name, tool);
  }

  get(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  listAll(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  getDefinitions(): ToolDefinition[] {
    return this.listAll().map(t => t.definition);
  }
}
