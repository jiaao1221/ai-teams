import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { EventRepository } from "@/lib/db/repositories/event";
import { DB } from "@/lib/db";

describe("WorkflowRunRepository", () => {
  let db: DB;
  let runRepo: WorkflowRunRepository;
  let eventRepo: EventRepository;
  let projectId: string;
  let workflowId: string;

  beforeEach(() => {
    db = createTestDb();
    const pRepo = new ProjectRepository(db);
    const wRepo = new WorkflowRepository(db);
    const p = pRepo.create({ name: "P", description: "" });
    const w = wRepo.create({ projectId: p.id });
    projectId = p.id;
    workflowId = w.id;
    runRepo = new WorkflowRunRepository(db);
    eventRepo = new EventRepository(db);
  });

  it("creates a run and appends events", () => {
    const run = runRepo.create({ projectId, workflowId });
    expect(run.status).toBe("running");

    eventRepo.append({
      workflowId,
      runId: run.id,
      type: "phase_started",
      payload: { phase: "brainstorming" },
    });

    const events = eventRepo.findByRun(run.id);
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("phase_started");
  });

  it("lists runs by project", () => {
    runRepo.create({ projectId, workflowId });
    runRepo.create({ projectId, workflowId });
    expect(runRepo.findByProject(projectId)).toHaveLength(2);
  });

  it("completes a run", () => {
    const run = runRepo.create({ projectId, workflowId });
    const completed = runRepo.complete(run.id, "completed");
    expect(completed.status).toBe("completed");
    expect(completed.completedAt).toBeDefined();
  });

  it("finds the latest paused run for a workflow", () => {
    const run = runRepo.create({ projectId, workflowId });
    runRepo.updateStatus(run.id, "paused");
    expect(runRepo.findLatestByWorkflow(workflowId)?.status).toBe("paused");
  });
});
