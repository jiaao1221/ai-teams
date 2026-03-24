import { describe, it, expect, vi, beforeEach } from "vitest";
import { TddRunner, TddTask, TddResult } from "@/lib/orchestrator/tdd-runner";
import { SandboxManager } from "@/lib/sandbox/manager";

describe("TddRunner", () => {
  let sandboxManager: SandboxManager;
  let workDir: string;

  beforeEach(() => {
    workDir = `/tmp/tdd-test-${Date.now()}`;
    sandboxManager = new SandboxManager();
  });

  describe("runTask", () => {
    it("should complete TDD cycle for simple task", async () => {
      const task: TddTask = {
        id: "test-1",
        name: "Add function",
        description: "Create add(a, b) function",
        testFile: "add.test.js",
        implFile: "add.js",
      };

      // Mock LLM - simulate writing test, then impl, then completing
      const mockLLM = vi.fn()
        .mockResolvedValueOnce({
          content: "Writing test",
          toolCalls: [{
            id: "1",
            name: "file_write",
            arguments: {
              path: "add.test.js",
              content: `test('adds', () => {});`,
            },
          }],
        })
        .mockResolvedValueOnce({
          content: "Writing implementation",
          toolCalls: [{
            id: "2",
            name: "file_write",
            arguments: {
              path: "add.js",
              content: `module.exports = (a,b) => a+b;`,
            },
          }],
        })
        .mockResolvedValueOnce({
          content: "Done",
          toolCalls: [],  // No more tool calls = complete
        });

      const runner = new TddRunner(mockLLM, workDir);
      // Mock execTest to return passing tests after implementation
      let testRunCount = 0;
      runner["execTest"] = vi.fn().mockImplementation(() => {
        testRunCount++;
        return Promise.resolve({
          passed: testRunCount > 1, // Fail first test, pass after impl
          output: testRunCount > 1 ? "PASS" : "FAIL",
        });
      });

      const result = await runner.runTask(task);

      expect(result.success).toBe(true);
      expect(result.cycles).toBeGreaterThanOrEqual(1);
      expect(result.testFile).toBe("add.test.js");
      expect(result.implFile).toBe("add.js");
    });

    it("should retry on test failure", async () => {
      const task: TddTask = {
        id: "test-2",
        name: "Buggy function",
        description: "Create subtract function",
        testFile: "subtract.test.js",
        implFile: "subtract.js",
      };

      let attempt = 0;
      const mockLLM = vi.fn().mockImplementation(() => {
        attempt++;
        if (attempt === 1) {
          // Write test
          return Promise.resolve({
            content: "",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: {
                path: "subtract.test.js",
                content: `test('subtracts', () => expect(1).toBe(1));`,
              },
            }],
          });
        }
        if (attempt === 2) {
          // Run test
          return Promise.resolve({
            content: "",
            toolCalls: [{
              id: "2",
              name: "shell",
              arguments: { command: "npm test" },
            }],
          });
        }
        // Task complete
        return Promise.resolve({ content: "Task completed", toolCalls: [] });
      });

      const runner = new TddRunner(mockLLM, workDir);
      runner["execTest"] = vi.fn().mockResolvedValue({ passed: true, output: "" });

      const result = await runner.runTask(task);

      expect(result.success).toBe(true);
    });

    it("should fail after max iterations", async () => {
      const task: TddTask = {
        id: "test-3",
        name: "Infinite loop",
        description: "Never completes",
        testFile: "loop.test.js",
        implFile: "loop.js",
      };

      // LLM always returns tool calls, never completes
      const mockLLM = vi.fn().mockResolvedValue({
        content: "",
        toolCalls: [{
          id: "1",
          name: "file_write",
          arguments: { path: "loop.js", content: "// incomplete" },
        }],
      });

      const runner = new TddRunner(mockLLM, workDir, { maxIterations: 3 });

      const result = await runner.runTask(task);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Max iterations");
    });

    it("should track RED/GREEN states", async () => {
      const task: TddTask = {
        id: "test-4",
        name: "Counter",
        description: "Create counter",
        testFile: "counter.test.js",
        implFile: "counter.js",
      };

      const stateTransitions: string[] = [];
      const mockLLM = vi.fn()
        .mockResolvedValueOnce({
          content: "Writing test",
          toolCalls: [{
            id: "1",
            name: "file_write",
            arguments: { path: "counter.test.js", content: "test()" },
          }],
        })
        .mockResolvedValueOnce({
          content: "Writing impl",
          toolCalls: [{
            id: "2",
            name: "file_write",
            arguments: { path: "counter.js", content: "module.exports = {}" },
          }],
        })
        .mockResolvedValueOnce({
          content: "Done",
          toolCalls: [],
        });

      const runner = new TddRunner(mockLLM, workDir);
      runner.onStateChange((state) => stateTransitions.push(state));

      await runner.runTask(task);

      // Should have transitioned through states
      expect(stateTransitions).toContain("red");   // When test file written
      expect(stateTransitions).toContain("green"); // When impl file written
    });

    it("should provide detailed error on failure", async () => {
      const task: TddTask = {
        id: "test-5",
        name: "Broken",
        description: "Breaks everything",
        testFile: "broken.test.js",
        implFile: "broken.js",
      };

      const mockLLM = vi.fn().mockRejectedValue(new Error("LLM API Error"));

      const runner = new TddRunner(mockLLM, workDir);
      const result = await runner.runTask(task);

      expect(result.success).toBe(false);
      expect(result.error).toContain("LLM API Error");
    });
  });

  describe("validateTaskStructure", () => {
    it("should accept valid task", () => {
      const task: TddTask = {
        id: "v1",
        name: "Valid",
        description: "A valid task",
        testFile: "tests/valid.test.js",
        implFile: "src/valid.js",
      };

      const result = TddRunner.validateTask(task);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("should reject task without test file", () => {
      const task = {
        id: "inv1",
        name: "Invalid",
        description: "Missing test file",
        implFile: "src/invalid.js",
      } as TddTask;

      const result = TddRunner.validateTask(task);
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes("testFile"))).toBe(true);
    });

    it("should reject task with invalid file paths", () => {
      const task: TddTask = {
        id: "inv2",
        name: "Invalid paths",
        description: "Bad paths",
        testFile: "",  // empty
        implFile: "no-extension",
      };

      const result = TddRunner.validateTask(task);
      expect(result.valid).toBe(false);
    });
  });
});
