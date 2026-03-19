import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { DB } from "@/lib/db";

describe("ProjectRepository", () => {
  let db: DB;
  let repo: ProjectRepository;

  beforeEach(() => {
    db = createTestDb();
    repo = new ProjectRepository(db);
  });

  it("creates and retrieves a project", () => {
    const project = repo.create({ name: "Test Project", description: "A test" });
    expect(project.id).toBeDefined();
    expect(project.name).toBe("Test Project");
    expect(project.phase).toBe("brainstorming");

    const found = repo.findById(project.id);
    expect(found).toEqual(project);
  });

  it("lists all projects", () => {
    repo.create({ name: "P1", description: "" });
    repo.create({ name: "P2", description: "" });
    const all = repo.findAll();
    expect(all).toHaveLength(2);
  });

  it("updates a project", () => {
    const project = repo.create({ name: "Old", description: "" });
    const updated = repo.update(project.id, { name: "New", phase: "planning" });
    expect(updated.name).toBe("New");
    expect(updated.phase).toBe("planning");
  });

  it("deletes a project", () => {
    const project = repo.create({ name: "ToDelete", description: "" });
    repo.delete(project.id);
    expect(repo.findById(project.id)).toBeUndefined();
  });
});
