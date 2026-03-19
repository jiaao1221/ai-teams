import { describe, it, expect } from "vitest";
import { ToolRegistry } from "@/lib/agents/tools";
import { FileReadTool } from "@/lib/agents/tools/file-read";
import { FileWriteTool } from "@/lib/agents/tools/file-write";
import { ShellTool } from "@/lib/agents/tools/shell";

describe("ToolRegistry", () => {
  it("registers and retrieves tools", () => {
    const registry = new ToolRegistry();
    registry.register(new FileReadTool());
    expect(registry.get("file_read")).toBeDefined();
    expect(registry.get("nonexistent")).toBeUndefined();
  });

  it("lists all registered tools", () => {
    const registry = new ToolRegistry();
    registry.register(new FileReadTool());
    registry.register(new FileWriteTool());
    registry.register(new ShellTool());
    expect(registry.listAll()).toHaveLength(3);
  });
});

describe("FileReadTool", () => {
  it("has correct definition", () => {
    const tool = new FileReadTool();
    expect(tool.name).toBe("file_read");
    expect(tool.definition.description).toBeDefined();
  });
});

describe("ShellTool", () => {
  it("has correct definition", () => {
    const tool = new ShellTool();
    expect(tool.name).toBe("shell");
  });
});
