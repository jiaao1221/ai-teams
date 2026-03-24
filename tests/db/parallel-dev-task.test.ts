import { describe, it, expect, beforeEach } from "vitest";
import { createDb } from "../../src/lib/db";
import { ParallelDevTaskRepository } from "../../src/lib/db/repositories/parallel-dev-task";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import { projects, workflows, workflowRuns } from "../../src/lib/db/schema";

describe("ParallelDevTaskRepository", () => {
  let db: ReturnType<typeof createDb>;
  let repo: ParallelDevTaskRepository;
  let testProjectId: string;
  let testWorkflowId: string;
  let testRunId: string;

  beforeEach(() => {
    db = createDb(":memory:");
    // 运行迁移创建表
    const migrationsPath = path.join(process.cwd(), "drizzle");
    migrate(db, { migrationsFolder: migrationsPath });
    repo = new ParallelDevTaskRepository(db);

    // 创建外键关联记录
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
  });

  it("应该能创建并行开发任务", () => {
    const task = repo.create({
      projectId: testProjectId,
      workflowRunId: testRunId,
      taskId: "task-001",
      title: "实现用户认证",
      description: "添加登录注册功能",
      targetFiles: ["src/auth.ts"],
      complexity: "M",
    });

    expect(task).toBeDefined();
    expect(task.title).toBe("实现用户认证");
    expect(task.status).toBe("pending");
    expect(task.taskId).toBe("task-001");
  });

  it("应该能按工作流运行查询任务", () => {
    const runId2 = `run2-${Date.now()}`;
    db.insert(workflowRuns).values({
      id: runId2,
      projectId: testProjectId,
      workflowId: testWorkflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();

    repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t1", title: "任务1" });
    repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t2", title: "任务2" });
    repo.create({ projectId: testProjectId, workflowRunId: runId2, taskId: "t3", title: "任务3" });

    const tasks = repo.findByWorkflowRun(testRunId);
    expect(tasks).toHaveLength(2);
  });

  it("应该能按项目查询任务", () => {
    const projectId2 = `proj2-${Date.now()}`;
    db.insert(projects).values({
      id: projectId2,
      name: "Test Project 2",
      description: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).run();

    const runId2 = `run2-${Date.now()}`;
    db.insert(workflowRuns).values({
      id: runId2,
      projectId: projectId2,
      workflowId: testWorkflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();

    repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t1", title: "任务1" });
    repo.create({ projectId: projectId2, workflowRunId: runId2, taskId: "t2", title: "任务2" });

    const tasks = repo.findByProject(testProjectId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].taskId).toBe("t1");
  });

  it("应该能更新任务状态为 running", () => {
    const task = repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t1", title: "任务" });

    repo.markRunning(task.id, "dev-001", "/tmp/worktree/dev-001");

    const updated = repo.findById(task.id);
    expect(updated?.status).toBe("running");
    expect(updated?.assignedAgentId).toBe("dev-001");
    expect(updated?.worktreePath).toBe("/tmp/worktree/dev-001");
    expect(updated?.attempts).toBe(1);
    expect(updated?.startedAt).toBeDefined();
  });

  it("应该能标记任务为 completed", () => {
    const task = repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t1", title: "任务" });
    const reviewResult = { passed: true, score: 85 };

    repo.markCompleted(task.id, reviewResult);

    const updated = repo.findById(task.id);
    expect(updated?.status).toBe("completed");
    expect(updated?.completedAt).toBeDefined();
  });

  it("应该能标记任务为 failed", () => {
    const task = repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t1", title: "任务" });

    repo.markFailed(task.id, "测试失败");

    const updated = repo.findById(task.id);
    expect(updated?.status).toBe("failed");
    expect(updated?.errorMessage).toBe("测试失败");
  });

  it("应该能删除工作流运行的所有任务", () => {
    const runId2 = `run2-${Date.now()}`;
    db.insert(workflowRuns).values({
      id: runId2,
      projectId: testProjectId,
      workflowId: testWorkflowId,
      status: "running",
      startedAt: new Date().toISOString(),
    }).run();

    repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t1", title: "任务1" });
    repo.create({ projectId: testProjectId, workflowRunId: testRunId, taskId: "t2", title: "任务2" });
    repo.create({ projectId: testProjectId, workflowRunId: runId2, taskId: "t3", title: "任务3" });

    repo.deleteByWorkflowRun(testRunId);

    const r1Tasks = repo.findByWorkflowRun(testRunId);
    const r2Tasks = repo.findByWorkflowRun(runId2);
    expect(r1Tasks).toHaveLength(0);
    expect(r2Tasks).toHaveLength(1);
  });
});
