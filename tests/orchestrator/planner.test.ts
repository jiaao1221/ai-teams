import { describe, it, expect } from "vitest";
import { Planner, TaskPlan, PlannedTask } from "@/lib/orchestrator/planner";

describe("Planner", () => {
  describe("parseTasks", () => {
    it("should parse structured task list from planning output", () => {
      const planningOutput = `
## Task Breakdown

### Task 1: User Authentication
- Description: Implement user login with JWT tokens
- Test File: tests/auth/login.test.ts
- Implementation File: src/auth/login.ts
- Dependencies: []

### Task 2: Password Validation
- Description: Add password strength validation
- Test File: tests/auth/password.test.ts
- Implementation File: src/auth/password.ts
- Dependencies: [Task 1]

### Task 3: Session Management
- Description: Implement session refresh mechanism
- Test File: tests/auth/session.test.ts
- Implementation File: src/auth/session.ts
- Dependencies: [Task 1, Task 2]
`;

      const result = Planner.parseTasks(planningOutput);

      expect(result.tasks).toHaveLength(3);
      expect(result.tasks[0].name).toBe("User Authentication");
      expect(result.tasks[0].dependencies).toEqual([]);
      // Dependencies reference task IDs (task-1, task-2) not names
      expect(result.tasks[1].dependencies).toEqual(["task-1"]);
      expect(result.tasks[2].dependencies).toEqual(["task-1", "task-2"]);
    });

    it("should parse JSON format task list", () => {
      const jsonOutput = JSON.stringify({
        tasks: [
          {
            id: "auth-001",
            name: "User Login",
            description: "Implement JWT-based login",
            testFile: "tests/auth/login.test.ts",
            implFile: "src/auth/login.ts",
            dependencies: [],
          },
          {
            id: "auth-002",
            name: "Password Hash",
            description: "Add bcrypt password hashing",
            testFile: "tests/auth/hash.test.ts",
            implFile: "src/auth/hash.ts",
            dependencies: ["auth-001"],
          },
        ],
      });

      const result = Planner.parseTasks(jsonOutput);

      expect(result.tasks).toHaveLength(2);
      expect(result.tasks[0].id).toBe("auth-001");
      expect(result.tasks[1].dependencies).toContain("auth-001");
    });

    it("should detect and report invalid task structure", () => {
      const invalidOutput = "This is just plain text without task structure";

      expect(() => Planner.parseTasks(invalidOutput)).toThrow(
        /Invalid task structure/
      );
    });

    it("should validate all tasks have required fields", () => {
      const incompleteOutput = JSON.stringify({
        tasks: [
          {
            id: "task-1",
            name: "Incomplete Task",
            // missing description, testFile, implFile
            dependencies: [],
          },
        ],
      });

      expect(() => Planner.parseTasks(incompleteOutput)).toThrow();
    });
  });

  describe("buildDependencyGraph", () => {
    it("should build valid DAG from tasks", () => {
      const tasks: PlannedTask[] = [
        {
          id: "t1",
          name: "Task 1",
          description: "First task",
          testFile: "tests/t1.test.ts",
          implFile: "src/t1.ts",
          dependencies: [],
        },
        {
          id: "t2",
          name: "Task 2",
          description: "Second task",
          testFile: "tests/t2.test.ts",
          implFile: "src/t2.ts",
          dependencies: ["t1"],
        },
        {
          id: "t3",
          name: "Task 3",
          description: "Third task",
          testFile: "tests/t3.test.ts",
          implFile: "src/t3.ts",
          dependencies: ["t1"],
        },
      ];

      const graph = Planner.buildDependencyGraph({ tasks });

      expect(graph.getInDegree("t1")).toBe(0);
      expect(graph.getInDegree("t2")).toBe(1);
      expect(graph.getInDegree("t3")).toBe(1);
      expect(graph.getReadyTasks()).toEqual(["t1"]);
    });

    it("should detect circular dependencies", () => {
      const tasks: PlannedTask[] = [
        {
          id: "a",
          name: "Task A",
          description: "Task A",
          testFile: "tests/a.test.ts",
          implFile: "src/a.ts",
          dependencies: ["c"],
        },
        {
          id: "b",
          name: "Task B",
          description: "Task B",
          testFile: "tests/b.test.ts",
          implFile: "src/b.ts",
          dependencies: ["a"],
        },
        {
          id: "c",
          name: "Task C",
          description: "Task C",
          testFile: "tests/c.test.ts",
          implFile: "src/c.ts",
          dependencies: ["b"],
        },
      ];

      expect(() => Planner.buildDependencyGraph({ tasks })).toThrow(
        /Circular dependency/
      );
    });
  });

  describe("validateTaskGranularity", () => {
    it("should accept well-defined tasks", () => {
      const tasks: PlannedTask[] = [
        {
          id: "t1",
          name: "Login Handler",
          description:
            "Create login handler that validates credentials and returns JWT token",
          testFile: "tests/auth/login.test.ts",
          implFile: "src/auth/login.ts",
          dependencies: [],
        },
      ];

      const result = Planner.validateTaskGranularity({ tasks });

      expect(result.valid).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it("should flag vague task descriptions", () => {
      const tasks: PlannedTask[] = [
        {
          id: "t1",
          name: "Auth Stuff",
          description: "Handle auth", // too short and vague
          testFile: "tests/auth.test.ts",
          implFile: "src/auth.ts",
          dependencies: [],
        },
      ];

      const result = Planner.validateTaskGranularity({ tasks });

      expect(result.valid).toBe(false);
      expect(result.issues.some((i) => i.includes("vague"))).toBe(true);
    });
  });
});
