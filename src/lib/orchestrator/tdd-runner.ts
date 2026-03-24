import { FileWriteTool, FileReadTool, ShellTool } from "../agents/tools";
import { AgentTool } from "../agents/tools/index";
import { ChatMessage, ToolCall, ChatResponse } from "../llm/types";

export interface TddTask {
  id: string;
  name: string;
  description: string;
  testFile: string;
  implFile: string;
}

export interface TddResult {
  success: boolean;
  taskId: string;
  testFile: string;
  implFile: string;
  cycles: number;
  error?: string;
}

export interface TaskValidationResult {
  valid: boolean;
  errors: string[];
}

type TddState = "idle" | "red" | "green" | "refactor" | "complete" | "failed";

interface TddOptions {
  maxIterations?: number;
  requireFailingTestFirst?: boolean;
}

export class TddRunner {
  private tools: AgentTool[];
  private state: TddState = "idle";
  private stateCallback?: (state: TddState) => void;
  private iteration = 0;

  constructor(
    private llmProvider: (messages: ChatMessage[], tools?: AgentTool[]) => Promise<ChatResponse>,
    private workDir: string,
    private options: TddOptions = {}
  ) {
    this.tools = [new FileWriteTool(), new FileReadTool(), new ShellTool()];
    this.options.maxIterations = this.options.maxIterations ?? 50;
    this.options.requireFailingTestFirst = this.options.requireFailingTestFirst ?? true;
  }

  onStateChange(callback: (state: TddState) => void): void {
    this.stateCallback = callback;
  }

  private setState(state: TddState): void {
    this.state = state;
    if (this.stateCallback) {
      this.stateCallback(state);
    }
  }

  private async executeTool(toolCall: ToolCall): Promise<string> {
    const tool = this.tools.find((t) => t.name === toolCall.name);
    if (!tool) {
      return `Error: Tool '${toolCall.name}' not found`;
    }

    try {
      return await tool.execute(toolCall.arguments, this.workDir);
    } catch (err) {
      return `Error: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  async execTest(testFile?: string): Promise<{ passed: boolean; output: string }> {
    const shellTool = new ShellTool();
    const testCommand = testFile
      ? `npm test -- ${testFile} 2>&1`
      : "npm test 2>&1";

    try {
      const output = await shellTool.execute(
        { command: testCommand },
        this.workDir
      );
      // Simple heuristic: if output contains "PASS" or no "FAIL", assume passed
      const passed = output.includes("PASS") ||
        (!output.includes("FAIL") && !output.includes("failed"));
      return { passed, output };
    } catch (err) {
      const output = err instanceof Error ? err.message : String(err);
      return { passed: false, output };
    }
  }

  async runTask(task: TddTask): Promise<TddResult> {
    const validation = TddRunner.validateTask(task);
    if (!validation.valid) {
      return {
        success: false,
        taskId: task.id,
        testFile: task.testFile,
        implFile: task.implFile,
        cycles: 0,
        error: `Invalid task: ${validation.errors.join(", ")}`,
      };
    }

    this.setState("idle");
    this.iteration = 0;

    const messages: ChatMessage[] = [
      {
        role: "system",
        content: `You are a TDD (Test-Driven Development) assistant. Follow the RED-GREEN-REFACTOR cycle:
1. RED: Write a failing test first
2. GREEN: Write minimal code to make the test pass
3. REFACTOR: Clean up the code while keeping tests passing

Use available tools to create files and run tests. Work in directory: ${this.workDir}`,
      },
      {
        role: "user",
        content: `Task: ${task.name}\nDescription: ${task.description}\nTest file: ${task.testFile}\nImplementation file: ${task.implFile}\n\nStart with TDD cycle. Write the test first, then the implementation.`,
      },
    ];

    let testWritten = false;
    let implWritten = false;

    try {
      while (this.iteration < this.options.maxIterations!) {
        this.iteration++;

        const response = await this.llmProvider(
          messages,
          this.tools.map((t) => t)
        );

        // If no tool calls, assume task is complete
        if (!response.toolCalls || response.toolCalls.length === 0) {
          this.setState("complete");
          break;
        }

        messages.push({ role: "assistant", content: response.content || "" });

        // Process tool calls
        for (const toolCall of response.toolCalls) {
          const result = await this.executeTool(toolCall);
          messages.push({ role: "tool", content: result, toolCallId: toolCall.id });

          // Track state based on file operations
          if (toolCall.name === "file_write") {
            const path = toolCall.arguments.path as string;
            if (path.includes(".test.") || path.includes(".spec.")) {
              testWritten = true;
              this.setState("red");
            } else if (path === task.implFile || path.endsWith(".js") || path.endsWith(".ts")) {
              implWritten = true;
              this.setState("green");
            }
          }

          // Run tests after file writes
          if (toolCall.name === "shell" || toolCall.name === "file_write") {
            if (testWritten) {
              const testResult = await this.execTest(task.testFile);
              if (testResult.passed && implWritten) {
                this.setState("green");
                // Task seems complete
                if (this.iteration > 3) {
                  this.setState("complete");
                  return {
                    success: true,
                    taskId: task.id,
                    testFile: task.testFile,
                    implFile: task.implFile,
                    cycles: this.iteration,
                  };
                }
              }
            }
          }
        }
      }

      if (this.iteration >= this.options.maxIterations!) {
        return {
          success: false,
          taskId: task.id,
          testFile: task.testFile,
          implFile: task.implFile,
          cycles: this.iteration,
          error: `Max iterations (${this.options.maxIterations}) reached`,
        };
      }

      return {
        success: true,
        taskId: task.id,
        testFile: task.testFile,
        implFile: task.implFile,
        cycles: this.iteration,
      };
    } catch (err) {
      this.setState("failed");
      return {
        success: false,
        taskId: task.id,
        testFile: task.testFile,
        implFile: task.implFile,
        cycles: this.iteration,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  static validateTask(task: TddTask): TaskValidationResult {
    const errors: string[] = [];

    if (!task.id) errors.push("Missing id");
    if (!task.name) errors.push("Missing name");
    if (!task.description) errors.push("Missing description");

    if (!task.testFile) {
      errors.push("Missing testFile");
    } else if (!task.testFile.match(/\.(test|spec)\.(js|ts|jsx|tsx)$/)) {
      errors.push("Invalid testFile format (should be *.test.js or similar)");
    }

    if (!task.implFile) {
      errors.push("Missing implFile");
    } else if (!task.implFile.match(/\.(js|ts|jsx|tsx|py|java|go|rs)$/)) {
      errors.push("Invalid implFile format");
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}
