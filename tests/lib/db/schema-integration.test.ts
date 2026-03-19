import { describe, it, expect } from "vitest";
import { createTestDb } from "./helpers";
import * as schema from "@/lib/db/schema";

describe("schema integration", () => {
  it("creates tables and inserts a project", () => {
    const db = createTestDb();
    db.insert(schema.projects).values({
      id: "test-1",
      name: "Test",
      description: "",
      phase: "brainstorming",
      config: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).run();
    const result = db.select().from(schema.projects).all();
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Test");
  });
});
