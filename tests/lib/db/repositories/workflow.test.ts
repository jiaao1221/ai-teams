import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { DB } from "@/lib/db";

describe("WorkflowRepository", () => {
  let db: DB;
  let projectRepo: ProjectRepository;
  let repo: WorkflowRepository;
  let projectId: string;

  beforeEach(() => {
    db = createTestDb();
    projectRepo = new ProjectRepository(db);
    repo = new WorkflowRepository(db);
    const project = projectRepo.create({ name: "Test", description: "" });
    projectId = project.id;
  });

  it("creates a workflow with nodes and edges", () => {
    const wf = repo.create({ projectId });
    expect(wf.id).toBeDefined();
    expect(wf.status).toBe("idle");

    const node = repo.addNode(wf.id, {
      type: "phase",
      positionX: 0,
      positionY: 0,
      data: { phase: "brainstorming", label: "头脑风暴", description: "" },
    });
    expect(node.id).toBeDefined();

    const node2 = repo.addNode(wf.id, {
      type: "phase",
      positionX: 200,
      positionY: 0,
      data: { phase: "planning", label: "规划", description: "" },
    });

    const edge = repo.addEdge(wf.id, {
      source: node.id,
      target: node2.id,
      type: "sequence",
    });
    expect(edge.id).toBeDefined();
  });

  it("retrieves workflow with nodes and edges", () => {
    const wf = repo.create({ projectId });
    repo.addNode(wf.id, { type: "phase", positionX: 0, positionY: 0, data: {} });
    repo.addNode(wf.id, { type: "task", positionX: 100, positionY: 0, data: {} });

    const full = repo.findByIdWithGraph(wf.id);
    expect(full).toBeDefined();
    expect(full!.nodes).toHaveLength(2);
  });

  it("updates workflow status", () => {
    const wf = repo.create({ projectId });
    const updated = repo.updateStatus(wf.id, "running");
    expect(updated.status).toBe("running");
  });

  it("deletes a workflow and its nodes/edges", () => {
    const wf = repo.create({ projectId });
    repo.addNode(wf.id, { type: "phase", positionX: 0, positionY: 0, data: {} });
    repo.delete(wf.id);
    expect(repo.findById(wf.id)).toBeUndefined();
  });
});
