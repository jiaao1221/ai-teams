import { describe, it, expect } from "vitest";
import { GateChecker, GateCondition } from "@/lib/orchestrator/gates";

describe("GateChecker", () => {
  it("passes when all conditions met", () => {
    const conditions: GateCondition[] = [
      { type: "artifact_exists", target: "spec", met: true },
      { type: "review_passed", target: "spec-review", met: true },
    ];
    expect(GateChecker.evaluate(conditions)).toBe("passed");
  });

  it("fails when any condition not met", () => {
    const conditions: GateCondition[] = [
      { type: "artifact_exists", target: "spec", met: true },
      { type: "human_approved", target: "user", met: false },
    ];
    expect(GateChecker.evaluate(conditions)).toBe("waiting_human");
  });

  it("returns pending when no conditions", () => {
    expect(GateChecker.evaluate([])).toBe("pending");
  });

  it("identifies blocking condition type", () => {
    const conditions: GateCondition[] = [
      { type: "tests_passed", target: "all", met: false },
    ];
    expect(GateChecker.evaluate(conditions)).toBe("failed");
  });
});
