import { describe, it, expect, beforeEach } from "vitest";
import { TeamsWorkflowIntegration } from "../../src/lib/orchestrator/teams-integration";
import { createDb } from "../../src/lib/db";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import { projects, workflows, workflowRuns } from "../../src/lib/db/schema";
import type { TaskPlan } from "../../src/lib/orchestrator/planner";

describe("TeamsWorkflowIntegration", () => {
  let db: ReturnType<typeof createDb>;
  let integration: TeamsWorkflowIntegration;
  let testProjectId: string;
  let testRunId: string;

  beforeEach(() => {
    db = createDb(":memory:");
    const migrationsPath = path.join(process.cwd(), "drizzle");
    migrate(db, { migrationsFolder: migrationsPath });

    testProjectId = `proj-${Date.now()}`;
    const testWorkflowId = `wf-${Date.now()}`;
    testRunId = `run-${Date.now()}`;

    db.insert(projects).values({
      id: testProjectId,
      name: "Test Project",
      description: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).run();

    db.insert(workflows).values({
      id: testWorkflowId,
      projectId: testProjectId,
      status: "running",
    }).run();

    db.insert(workflowRuns).values({
      id: testRunId,
      projectId: testProjectId,
      workflowId: testWorkflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();

    integration = new TeamsWorkflowIntegration(db, {
      projectId: testProjectId,
      workflowId: testWorkflowId,
      workflowRunId: testRunId,
      worktreeBasePath: `.claude/worktrees/test/${testProjectId}`,
      maxConcurrentAgents: 2,
    });
  });

  describe("createTasksFromPlan", () => {
    it("应该能从 TaskPlan 创建 DevTask", async () => {
      const plan: TaskPlan = {
        tasks: [
          {
            id: "task-1",
            name: "实现登录",
            description: "添加用户登录功能",
            testFile: "tests/auth.test.ts",
            implFile: "src/auth.ts",
            dependencies: [],
          },
          {
            id: "task-2",
            name: "实现注册",
            description: "添加用户注册功能",
            testFile: "tests/register.test.ts",
            implFile: "src/register.ts",
            dependencies: ["task-1"],
          },
        ],
      };

      const tasks = await integration.createTasksFromPlan(plan);

      expect(tasks).toHaveLength(2);
      expect(tasks[0].title).toBe("实现登录");
      expect(tasks[0].id).toBe("task-1");
      expect(tasks[1].dependencies).toContain("task-1");
    });

    it("应该推断 TypeScript React 能力", async () => {
      const plan: TaskPlan = {
        tasks: [
          {
            id: "task-1",
            name: "实现组件",
            description: "创建 React 组件",
            testFile: "tests/component.test.tsx",
            implFile: "src/component.tsx",
            dependencies: [],
          },
        ],
      };

      const tasks = await integration.createTasksFromPlan(plan);

      expect(tasks[0].requiredCapabilities).toContain("typescript");
      expect(tasks[0].requiredCapabilities).toContain("react");
    });

    it("应该推断复杂度", async () => {
      const plan: TaskPlan = {
        tasks: [
          { id: "t1", name: "简单任务", description: "simple task", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
          { id: "t2", name: "复杂任务", description: "complex task", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
        ],
      };

      const tasks = await integration.createTasksFromPlan(plan);

      expect(tasks[0].estimatedComplexity).toBe("S");
      expect(tasks[1].estimatedComplexity).toBe("L");
    });
  });

  describe("registerAgents", () => {
    it("应该能注册多个 Dev Agents 和一个 Reviewer", () => {
      integration.registerAgents(3);

      const status = integration.getStatus();
      expect(status.agents.total).toBe(4); // 3 dev + 1 reviewer
    });

    it("应该注册具有正确能力的 Agents", () => {
      integration.registerAgents(2);

      const agents = integration.getAgents();
      const devAgents = agents.filter((a) => a.type === "developer");
      const reviewerAgents = agents.filter((a) => a.type === "reviewer");

      expect(devAgents).toHaveLength(2);
      expect(reviewerAgents).toHaveLength(1);
      expect(reviewerAgents[0].capabilities).toContain("review");
    });
  });

  describe("getStatus", () => {
    it("应该返回正确的初始状态", () => {
      const status = integration.getStatus();

      expect(status.totalTasks).toBe(0);
      expect(status.pendingTasks).toBe(0);
      expect(status.agents.total).toBe(0);
    });

    it("创建任务后应该更新状态", async () => {
      const plan: TaskPlan = {
        tasks: [
          { id: "t1", name: "任务1", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
        ],
      };

      await integration.createTasksFromPlan(plan);
      const status = integration.getStatus();

      expect(status.totalTasks).toBe(1);
      expect(status.pendingTasks).toBe(1);
    });
  });
});
