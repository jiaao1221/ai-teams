import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";
import { DB } from "@/lib/db";

describe("ArtifactRepository", () => {
  let db: DB;
  let repo: ArtifactRepository;
  let projectId: string;

  beforeEach(() => {
    db = createTestDb();
    const projectRepo = new ProjectRepository(db);
    const project = projectRepo.create({ name: "P", description: "" });
    projectId = project.id;
    repo = new ArtifactRepository(db);
  });

  it("creates a document artifact with inline content", () => {
    const a = repo.create({ projectId, type: "spec", name: "PRD.md", content: "# PRD" });
    expect(a.content).toBe("# PRD");
    expect(a.contentRef).toBeNull();
  });

  it("creates a code artifact with file reference", () => {
    const a = repo.create({ projectId, type: "code", name: "index.ts", contentRef: "/sandbox/src/index.ts" });
    expect(a.contentRef).toBe("/sandbox/src/index.ts");
  });

  it("finds artifacts by project and type", () => {
    repo.create({ projectId, type: "spec", name: "A", content: "" });
    repo.create({ projectId, type: "code", name: "B", contentRef: "/x" });
    expect(repo.findByProject(projectId)).toHaveLength(2);
    expect(repo.findByProjectAndType(projectId, "spec")).toHaveLength(1);
  });

  it("increments version on update", () => {
    const a = repo.create({ projectId, type: "spec", name: "A", content: "v1" });
    const updated = repo.updateContent(a.id, "v2");
    expect(updated.version).toBe(2);
    expect(updated.content).toBe("v2");
  });
});
