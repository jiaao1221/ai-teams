import { describe, it, expect, vi, beforeEach } from "vitest";
import { WorkflowRunner } from "../../src/lib/orchestrator/runner";
import { WorkflowEngine } from "../../src/lib/orchestrator/engine";
import { createDb } from "../../src/lib/db";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import { projects, workflows, workflowRuns } from "../../src/lib/db/schema";
import type { TaskPlan } from "../../src/lib/orchestrator/planner";

describe("WorkflowRunner Teams Integration", () => {
  let db: ReturnType<typeof createDb>;
  let runner: WorkflowRunner;
  let testProjectId: string;
  let testWorkflowId: string;
  let testRunId: string;

  beforeEach(() => {
    db = createDb(":memory:");
    const migrationsPath = path.join(process.cwd(), "drizzle");
    migrate(db, { migrationsFolder: migrationsPath });

    testProjectId = `proj-${Date.now()}`;
    testWorkflowId = `wf-${Date.now()}`;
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

    const engine = new WorkflowEngine();
    runner = new WorkflowRunner(db, engine, testProjectId, testWorkflowId);
  });

  describe("isParallelDevEnabled", () => {
    it("当任务数 >= 3 且环境变量启用时应该返回 true", () => {
      process.env.ENABLE_PARALLEL_DEV = "true";

      const plan: TaskPlan = {
        tasks: [
          { id: "t1", name: "任务1", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
          { id: "t2", name: "任务2", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
          { id: "t3", name: "任务3", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
        ],
      };

      const result = (runner as unknown).isParallelDevEnabled(plan);
      expect(result).toBe(true);
    });

    it("当任务数 < 3 时应该返回 false", () => {
      process.env.ENABLE_PARALLEL_DEV = "true";

      const plan: TaskPlan = {
        tasks: [
          { id: "t1", name: "任务1", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
          { id: "t2", name: "任务2", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
        ],
      };

      const result = (runner as unknown).isParallelDevEnabled(plan);
      expect(result).toBe(false);
    });

    it("当环境变量未启用时应该返回 false", () => {
      delete process.env.ENABLE_PARALLEL_DEV;

      const plan: TaskPlan = {
        tasks: [
          { id: "t1", name: "任务1", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
          { id: "t2", name: "任务2", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
          { id: "t3", name: "任务3", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
        ],
      };

      const result = (runner as unknown).isParallelDevEnabled(plan);
      expect(result).toBe(false);
    });
  });

  describe("generateParallelDevReport", () => {
    it("应该生成正确的并行开发报告", () => {
      const plan: TaskPlan = {
        tasks: [
          { id: "t1", name: "任务1", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
          { id: "t2", name: "任务2", description: "desc", testFile: "a.ts", implFile: "b.ts", dependencies: [] },
        ],
      };

      const result = { success: true, completed: ["t1"], failed: ["t2"] };

      const report = (runner as unknown).generateParallelDevReport(plan, result);

      expect(report).toContain("Parallel Development Report");
      expect(report).toContain("Total Tasks: 2");
      expect(report).toContain("Successful: 1");
      expect(report).toContain("Failed: 1");
      expect(report).toContain("✅ 任务1");
      expect(report).toContain("❌ 任务2");
    });
  });
});
