import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { SandboxManager } from "@/lib/sandbox/manager";
import { FileWriteTool, FileReadTool, ShellTool } from "@/lib/agents/tools";
import { join } from "path";
import { mkdtempSync, rmSync, existsSync } from "fs";
import { tmpdir } from "os";

describe("Phase 1: Sandbox and Tools Integration", () => {
  const testProjectId = `test-project-${Date.now()}`;
  let sandboxManager: SandboxManager;
  let workDir: string;

  beforeAll(() => {
    // Create a temp directory for testing
    workDir = mkdtempSync(join(tmpdir(), "ai-teams-test-"));
    sandboxManager = new SandboxManager();
  });

  afterAll(() => {
    // Cleanup
    try {
      rmSync(workDir, { recursive: true });
    } catch {}
  });

  describe("SandboxManager", () => {
    it("should calculate correct workspace path", () => {
      const path = sandboxManager.getWorkspacePath(testProjectId);
      expect(path).toContain("data/sandboxes");
      expect(path).toContain(testProjectId);
      expect(path).toContain("workspace");
    });
  });

  describe("File Tools", () => {
    const fileWriteTool = new FileWriteTool();
    const fileReadTool = new FileReadTool();

    it("should write and read files", async () => {
      const testContent = "console.log('Hello, AI Teams!');";
      const testPath = "src/index.js";

      // Write file
      const writeResult = await fileWriteTool.execute(
        { path: testPath, content: testContent },
        workDir
      );
      expect(writeResult).toContain("Written to");

      // Read file back
      const readContent = await fileReadTool.execute({ path: testPath }, workDir);
      expect(readContent).toBe(testContent);
    });

    it("should create nested directories", async () => {
      const nestedPath = "lib/utils/helpers.ts";
      const content = "export const helper = () => {};";

      const result = await fileWriteTool.execute(
        { path: nestedPath, content },
        workDir
      );
      expect(result).toContain("Written to");

      // Verify file exists
      const fullPath = join(workDir, nestedPath);
      expect(existsSync(fullPath)).toBe(true);
    });
  });

  describe("Shell Tool", () => {
    const shellTool = new ShellTool();

    it("should execute shell commands", async () => {
      const result = await shellTool.execute(
        { command: "echo 'test output'" },
        workDir
      );
      expect(result).toContain("test output");
    });

    it("should run commands in correct working directory", async () => {
      // First create a file
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        { path: "test.txt", content: "hello" },
        workDir
      );

      // Then list files
      const result = await shellTool.execute({ command: "ls -la" }, workDir);
      expect(result).toContain("test.txt");
    });

    it("should handle npm --version", async () => {
      const result = await shellTool.execute(
        { command: "npm --version" },
        workDir
      );
      // Should return version number like "10.x.x"
      expect(result).toMatch(/\d+\.\d+/);
    });
  });

  describe("Tool Definitions", () => {
    it("should have correct tool definitions for LLM", () => {
      const fileWriteTool = new FileWriteTool();
      expect(fileWriteTool.definition.name).toBe("file_write");
      expect(fileWriteTool.definition.parameters).toHaveProperty("properties.path");
      expect(fileWriteTool.definition.parameters).toHaveProperty("properties.content");

      const fileReadTool = new FileReadTool();
      expect(fileReadTool.definition.name).toBe("file_read");
      expect(fileReadTool.definition.parameters).toHaveProperty("properties.path");

      const shellTool = new ShellTool();
      expect(shellTool.definition.name).toBe("shell");
      expect(shellTool.definition.parameters).toHaveProperty("properties.command");
    });
  });
});
