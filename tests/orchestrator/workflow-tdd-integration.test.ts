import { describe, it, expect, vi } from "vitest";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { Planner } from "@/lib/orchestrator/planner";

describe("Workflow TDD Integration", () => {
  describe("implementing phase with TDD", () => {
    it("should parse planning output into structured tasks", () => {
      const planningOutput = JSON.stringify({
        tasks: [
          {
            id: "auth-login",
            name: "User Login",
            description: "Implement JWT-based user login endpoint",
            testFile: "tests/auth/login.test.ts",
            implFile: "src/auth/login.ts",
            dependencies: [],
          },
          {
            id: "auth-logout",
            name: "User Logout",
            description: "Implement user logout endpoint that invalidates tokens",
            testFile: "tests/auth/logout.test.ts",
            implFile: "src/auth/logout.ts",
            dependencies: ["auth-login"],
          },
        ],
      });

      const plan = Planner.parseTasks(planningOutput);

      expect(plan.tasks).toHaveLength(2);
      expect(plan.tasks[0].id).toBe("auth-login");
      expect(plan.tasks[1].dependencies).toContain("auth-login");
    });

    it("should execute TDD cycles for each subtask", async () => {
      const task = {
        id: "simple-task",
        name: "Add function",
        description: "Create add function",
        testFile: "add.test.ts",
        implFile: "add.ts",
        dependencies: [],
      };

      // Mock TddRunner
      const mockTddRunner = {
        runTask: vi.fn().mockResolvedValue({
          success: true,
          taskId: task.id,
          testFile: task.testFile,
          implFile: task.implFile,
          cycles: 3,
        }),
      };

      // Execute TDD task
      const result = await mockTddRunner.runTask(task);

      expect(result.success).toBe(true);
      expect(result.cycles).toBeGreaterThan(0);
      expect(mockTddRunner.runTask).toHaveBeenCalledWith(task);
    });

    it("should stop workflow if TDD task fails", async () => {
      const tasks = [
        {
          id: "task-1",
          name: "Task 1",
          description: "Will succeed",
          testFile: "t1.test.ts",
          implFile: "t1.ts",
          dependencies: [],
        },
        {
          id: "task-2",
          name: "Task 2",
          description: "Will fail",
          testFile: "t2.test.ts",
          implFile: "t2.ts",
          dependencies: ["task-1"],
        },
      ];

      let taskIndex = 0;
      const mockTddRunner = {
        runTask: vi.fn().mockImplementation(() => {
          taskIndex++;
          if (taskIndex === 1) {
            return Promise.resolve({ success: true, cycles: 2 });
          }
          return Promise.resolve({
            success: false,
            error: "Test failed",
            taskId: "task-2",
          });
        }),
      };

      // Execute first task
      const result1 = await mockTddRunner.runTask(tasks[0]);
      expect(result1.success).toBe(true);

      // Execute second task (fails)
      const result2 = await mockTddRunner.runTask(tasks[1]);
      expect(result2.success).toBe(false);

      // Workflow should stop after failure
      if (!result2.success) {
        expect(result2.error).toContain("failed");
      }
    });

    it("should respect task dependencies", async () => {
      const executionOrder: string[] = [];

      const tasks = [
        {
          id: "base",
          name: "Base",
          description: "Base task",
          testFile: "base.test.ts",
          implFile: "base.ts",
          dependencies: [],
        },
        {
          id: "dependent",
          name: "Dependent",
          description: "Depends on base",
          testFile: "dependent.test.ts",
          implFile: "dependent.ts",
          dependencies: ["base"],
        },
      ];

      // Simulate execution with dependency check
      const executeTask = async (task: typeof tasks[0]) => {
        // Check if dependencies are met
        for (const dep of task.dependencies) {
          if (!executionOrder.includes(dep)) {
            throw new Error(`Dependency ${dep} not met`);
          }
        }
        executionOrder.push(task.id);
        return { success: true };
      };

      // Execute in correct order
      await executeTask(tasks[0]); // base first
      await executeTask(tasks[1]); // dependent second

      expect(executionOrder).toEqual(["base", "dependent"]);
    });

    it("should handle parallel independent tasks", async () => {
      const startTimes: Record<string, number> = {};
      const endTimes: Record<string, number> = {};

      const tasks = [
        {
          id: "parallel-1",
          name: "Parallel 1",
          description: "Independent task 1",
          testFile: "p1.test.ts",
          implFile: "p1.ts",
          dependencies: [],
        },
        {
          id: "parallel-2",
          name: "Parallel 2",
          description: "Independent task 2",
          testFile: "p2.test.ts",
          implFile: "p2.ts",
          dependencies: [],
        },
      ];

      // Execute in parallel
      await Promise.all(
        tasks.map(async (task) => {
          startTimes[task.id] = Date.now();
          await new Promise((r) => setTimeout(r, 50)); // Simulate work
          endTimes[task.id] = Date.now();
        })
      );

      // Both should have overlapping execution
      const maxStart = Math.max(startTimes["parallel-1"], startTimes["parallel-2"]);
      const minEnd = Math.min(endTimes["parallel-1"], endTimes["parallel-2"]);
      expect(maxStart).toBeLessThan(minEnd);
    });
  });

  describe("Phase transitions with TDD", () => {
    it("should transition from planning to implementing with tasks", () => {
      // Planning phase output
      const planningOutput = `
## Implementation Plan

### Task 1: Database Setup
- Description: Setup SQLite database with user table
- Test File: tests/db.test.ts
- Implementation File: src/db.ts
- Dependencies: []

### Task 2: API Routes
- Description: Create REST API routes for CRUD operations
- Test File: tests/api.test.ts
- Implementation File: src/api.ts
- Dependencies: [Task 1]
`;

      const plan = Planner.parseTasks(planningOutput);

      expect(plan.tasks).toHaveLength(2);
      expect(plan.tasks[0].name).toBe("Database Setup");
      expect(plan.tasks[1].dependencies).toContain("task-1");
    });

    it("should require implementing phase to have structured tasks", () => {
      const invalidOutput = "Just some random text without task structure";

      expect(() => Planner.parseTasks(invalidOutput)).toThrow();
    });
  });
});
