import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { TaskRepository } from "@/lib/db/repositories/task";
import { DB } from "@/lib/db";

describe("TaskRepository", () => {
  let db: DB;
  let repo: TaskRepository;
  let workflowId: string;

  beforeEach(() => {
    db = createTestDb();
    const projectRepo = new ProjectRepository(db);
    const wfRepo = new WorkflowRepository(db);
    const project = projectRepo.create({ name: "P", description: "" });
    const wf = wfRepo.create({ projectId: project.id });
    workflowId = wf.id;
    repo = new TaskRepository(db);
  });

  it("creates a task with dependencies", () => {
    const t1 = repo.create({ workflowId, title: "Task 1", description: "First" });
    const t2 = repo.create({ workflowId, title: "Task 2", description: "Second", dependsOn: [t1.id] });
    expect(t2.dependsOn).toEqual([t1.id]);
  });

  it("finds ready tasks (no unmet dependencies)", () => {
    const t1 = repo.create({ workflowId, title: "T1", description: "" });
    repo.create({ workflowId, title: "T2", description: "", dependsOn: [t1.id] });
    const ready = repo.findReady(workflowId);
    expect(ready).toHaveLength(1);
    expect(ready[0].id).toBe(t1.id);
  });

  it("updates task status", () => {
    const t = repo.create({ workflowId, title: "T", description: "" });
    const updated = repo.updateStatus(t.id, "running");
    expect(updated.status).toBe("running");
  });

  it("finds tasks by workflow", () => {
    repo.create({ workflowId, title: "T1", description: "" });
    repo.create({ workflowId, title: "T2", description: "" });
    expect(repo.findByWorkflow(workflowId)).toHaveLength(2);
  });
});
