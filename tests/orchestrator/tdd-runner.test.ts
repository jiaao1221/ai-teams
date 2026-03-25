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

      // Mock LLM - simulate TDD cycle: write test (RED), then impl (GREEN), then complete
      const mockLLM = vi.fn()
        .mockResolvedValueOnce({
          content: "Writing test first (RED phase)",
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
          content: "Writing implementation (GREEN phase)",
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
      // Mock execTest to return: first fail (RED), then pass after impl (GREEN)
      let testRunCount = 0;
      runner["execTest"] = vi.fn().mockImplementation(() => {
        testRunCount++;
        return Promise.resolve({
          passed: testRunCount > 1, // Fail first test (RED), pass after impl (GREEN)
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
          // Step 1: Write test first (RED phase)
          return Promise.resolve({
            content: "Writing test",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: {
                path: "subtract.test.js",
                content: `test('subtracts', () => expect(subtract(3,2)).toBe(1));`,
              },
            }],
          });
        }
        if (attempt === 2) {
          // Step 2: Write implementation (GREEN phase)
          return Promise.resolve({
            content: "Writing implementation",
            toolCalls: [{
              id: "2",
              name: "file_write",
              arguments: {
                path: "subtract.js",
                content: `module.exports = (a,b) => a-b;`,
              },
            }],
          });
        }
        // Step 3: Task complete
        return Promise.resolve({ content: "Task completed", toolCalls: [] });
      });

      const runner = new TddRunner(mockLLM, workDir);
      // Mock execTest: first fails (RED), second passes (GREEN)
      let testRunCount = 0;
      runner["execTest"] = vi.fn().mockImplementation(() => {
        testRunCount++;
        return Promise.resolve({
          passed: testRunCount > 1,
          output: testRunCount > 1 ? "PASS" : "FAIL",
        });
      });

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

      // LLM writes test first, then keeps writing incomplete implementation
      let callCount = 0;
      const mockLLM = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          // First: write test
          return Promise.resolve({
            content: "Writing test",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: { path: "loop.test.js", content: "test('loop', () => {})" },
            }],
          });
        }
        // Then: keep writing incomplete implementation (never completes)
        return Promise.resolve({
          content: "",
          toolCalls: [{
            id: String(callCount),
            name: "file_write",
            arguments: { path: "loop.js", content: "// incomplete" },
          }],
        });
      });

      const runner = new TddRunner(mockLLM, workDir, { maxIterations: 3 });
      // Mock test to always fail (so we never reach green)
      runner["execTest"] = vi.fn().mockResolvedValue({
        passed: false,
        output: "FAIL",
      });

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
          content: "Writing test (RED)",
          toolCalls: [{
            id: "1",
            name: "file_write",
            arguments: { path: "counter.test.js", content: "test('counter', () => {})" },
          }],
        })
        .mockResolvedValueOnce({
          content: "Writing impl (GREEN)",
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

      // Mock execTest: first fails (RED), second passes (GREEN)
      let testRunCount = 0;
      runner["execTest"] = vi.fn().mockImplementation(() => {
        testRunCount++;
        return Promise.resolve({
          passed: testRunCount > 1,
          output: testRunCount > 1 ? "PASS" : "FAIL",
        });
      });

      await runner.runTask(task);

      // Should have transitioned through states
      expect(stateTransitions).toContain("red");   // When test file written
      expect(stateTransitions).toContain("green"); // When tests pass after impl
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

    describe("RED phase enforcement", () => {
      it("should fail if implementation file is written before test", async () => {
        const task: TddTask = {
          id: "test-red-1",
          name: "Wrong order",
          description: "Writes impl before test",
          testFile: "wrong.test.js",
          implFile: "wrong.js",
        };

        // LLM writes implementation file first (wrong!)
        const mockLLM = vi.fn().mockResolvedValueOnce({
          content: "Writing implementation first",
          toolCalls: [{
            id: "1",
            name: "file_write",
            arguments: {
              path: "wrong.js",
              content: `module.exports = () => {};`,
            },
          }],
        });

        const runner = new TddRunner(mockLLM, workDir);
        const result = await runner.runTask(task);

        expect(result.success).toBe(false);
        expect(result.error).toContain("必须先写测试文件");
      });

      it("should fail if test passes on first run (not RED)", async () => {
        const task: TddTask = {
          id: "test-red-2",
          name: "Test passes immediately",
          description: "Test should fail first",
          testFile: "immediate.test.js",
          implFile: "immediate.js",
        };

        // LLM writes test file
        const mockLLM = vi.fn()
          .mockResolvedValueOnce({
            content: "Writing test",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: {
                path: "immediate.test.js",
                content: `test('always passes', () => {});`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Done",
            toolCalls: [],
          });

        const runner = new TddRunner(mockLLM, workDir);
        // Mock test always passes (this is wrong for TDD)
        runner["execTest"] = vi.fn().mockResolvedValue({
          passed: true,
          output: "PASS",
        });

        const result = await runner.runTask(task);

        expect(result.success).toBe(false);
        expect(result.error).toContain("测试第一次运行就通过了");
      });

      it("should succeed with proper RED-GREEN cycle", async () => {
        const task: TddTask = {
          id: "test-red-3",
          name: "Proper TDD",
          description: "Follows TDD correctly",
          testFile: "proper.test.js",
          implFile: "proper.js",
        };

        const mockLLM = vi.fn()
          .mockResolvedValueOnce({
            content: "Writing failing test",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: {
                path: "proper.test.js",
                content: `test('adds', () => { expect(add(1,2)).toBe(3); });`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Writing implementation",
            toolCalls: [{
              id: "2",
              name: "file_write",
              arguments: {
                path: "proper.js",
                content: `module.exports = (a,b) => a+b;`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Done",
            toolCalls: [],
          });

        const runner = new TddRunner(mockLLM, workDir);
        let testRunCount = 0;
        runner["execTest"] = vi.fn().mockImplementation(() => {
          testRunCount++;
          // First test fails (RED), second passes (GREEN)
          return Promise.resolve({
            passed: testRunCount > 1,
            output: testRunCount > 1 ? "PASS" : "FAIL",
          });
        });

        const result = await runner.runTask(task);

        expect(result.success).toBe(true);
        expect(result.cycles).toBeGreaterThanOrEqual(1);
      });
    });

    describe("REFACTOR phase", () => {
      it("should enter refactor state after GREEN", async () => {
        const task: TddTask = {
          id: "test-refactor-1",
          name: "Refactor test",
          description: "Test refactor state transition",
          testFile: "refactor.test.js",
          implFile: "refactor.js",
        };

        const stateTransitions: string[] = [];
        const mockLLM = vi.fn()
          .mockResolvedValueOnce({
            content: "Writing test",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: {
                path: "refactor.test.js",
                content: `test('works', () => {});`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Writing implementation",
            toolCalls: [{
              id: "2",
              name: "file_write",
              arguments: {
                path: "refactor.js",
                content: `module.exports = () => {};`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Refactoring",
            toolCalls: [{
              id: "3",
              name: "file_write",
              arguments: {
                path: "refactor.js",
                content: `// Refactored\nmodule.exports = () => {};`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Done",
            toolCalls: [],
          });

        const runner = new TddRunner(mockLLM, workDir);
        runner.onStateChange((state) => stateTransitions.push(state));

        let testRunCount = 0;
        runner["execTest"] = vi.fn().mockImplementation(() => {
          testRunCount++;
          return Promise.resolve({
            passed: testRunCount > 1,
            output: testRunCount > 1 ? "PASS" : "FAIL",
          });
        });

        await runner.runTask(task);

        expect(stateTransitions).toContain("red");
        expect(stateTransitions).toContain("green");
        expect(stateTransitions).toContain("refactor");
      });

      it("should fail refactor if tests break during refactoring", async () => {
        const task: TddTask = {
          id: "test-refactor-2",
          name: "Bad refactor",
          description: "Breaks tests during refactor",
          testFile: "bad-refactor.test.js",
          implFile: "bad-refactor.js",
        };

        const mockLLM = vi.fn()
          .mockResolvedValueOnce({
            content: "Writing test",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: {
                path: "bad-refactor.test.js",
                content: `test('works', () => {});`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Writing implementation",
            toolCalls: [{
              id: "2",
              name: "file_write",
              arguments: {
                path: "bad-refactor.js",
                content: `module.exports = () => 'working';`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Refactoring (badly)",
            toolCalls: [{
              id: "3",
              name: "file_write",
              arguments: {
                path: "bad-refactor.js",
                content: `// Broken refactor`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Done",
            toolCalls: [],
          });

        const runner = new TddRunner(mockLLM, workDir);
        let testRunCount = 0;
        runner["execTest"] = vi.fn().mockImplementation(() => {
          testRunCount++;
          // First fails (RED), second passes (GREEN), third fails (broken refactor)
          if (testRunCount === 1) return Promise.resolve({ passed: false, output: "FAIL" });
          if (testRunCount === 2) return Promise.resolve({ passed: true, output: "PASS" });
          return Promise.resolve({ passed: false, output: "FAIL - refactor broke tests" });
        });

        const result = await runner.runTask(task);

        expect(result.success).toBe(false);
        expect(result.error).toContain("重构导致测试失败");
      });

      it("should complete full RED-GREEN-REFACTOR cycle", async () => {
        const task: TddTask = {
          id: "test-refactor-3",
          name: "Complete TDD",
          description: "Full RED-GREEN-REFACTOR cycle",
          testFile: "complete.test.js",
          implFile: "complete.js",
        };

        const mockLLM = vi.fn()
          .mockResolvedValueOnce({
            content: "RED: Writing failing test",
            toolCalls: [{
              id: "1",
              name: "file_write",
              arguments: {
                path: "complete.test.js",
                content: `test('adds', () => expect(add(1,2)).toBe(3));`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "GREEN: Writing minimal implementation",
            toolCalls: [{
              id: "2",
              name: "file_write",
              arguments: {
                path: "complete.js",
                content: `const add = (a,b) => a+b;\nmodule.exports = add;`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "REFACTOR: Improving code quality",
            toolCalls: [{
              id: "3",
              name: "file_write",
              arguments: {
                path: "complete.js",
                content: `/**\n * Adds two numbers\n * @param {number} a\n * @param {number} b\n */\nconst add = (a, b) => a + b;\nmodule.exports = add;`,
              },
            }],
          })
          .mockResolvedValueOnce({
            content: "Done",
            toolCalls: [],
          });

        const runner = new TddRunner(mockLLM, workDir);
        let testRunCount = 0;
        runner["execTest"] = vi.fn().mockImplementation(() => {
          testRunCount++;
          // RED: fail, GREEN: pass, REFACTOR: still pass
          return Promise.resolve({
            passed: testRunCount > 1,
            output: testRunCount > 1 ? "PASS" : "FAIL",
          });
        });

        const result = await runner.runTask(task);

        expect(result.success).toBe(true);
        expect(result.cycles).toBeGreaterThanOrEqual(3);
      });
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
