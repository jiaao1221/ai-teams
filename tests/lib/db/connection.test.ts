import { describe, it, expect } from "vitest";
import { createDb } from "@/lib/db";

describe("database connection", () => {
  it("creates an in-memory database", () => {
    const db = createDb(":memory:");
    expect(db).toBeDefined();
  });
});
