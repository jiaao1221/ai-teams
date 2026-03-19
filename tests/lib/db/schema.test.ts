import { describe, it, expect } from "vitest";
import * as schema from "@/lib/db/schema";

describe("schema", () => {
  it("exports all required tables", () => {
    expect(schema.projects).toBeDefined();
    expect(schema.workflows).toBeDefined();
    expect(schema.workflowNodes).toBeDefined();
    expect(schema.workflowEdges).toBeDefined();
    expect(schema.agents).toBeDefined();
    expect(schema.tasks).toBeDefined();
    expect(schema.artifacts).toBeDefined();
    expect(schema.gates).toBeDefined();
    expect(schema.workflowRuns).toBeDefined();
    expect(schema.messages).toBeDefined();
    expect(schema.workflowEvents).toBeDefined();
  });
});
