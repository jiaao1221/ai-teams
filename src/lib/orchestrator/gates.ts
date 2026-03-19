export interface GateCondition {
  type: "artifact_exists" | "review_passed" | "tests_passed" | "human_approved";
  target: string;
  met: boolean;
}

export type GateStatus = "pending" | "passed" | "failed" | "waiting_human";

export class GateChecker {
  static evaluate(conditions: GateCondition[]): GateStatus {
    if (conditions.length === 0) return "pending";
    const allMet = conditions.every(c => c.met);
    if (allMet) return "passed";
    const unmet = conditions.filter(c => !c.met);
    const needsHuman = unmet.some(c => c.type === "human_approved");
    if (needsHuman) return "waiting_human";
    return "failed";
  }

  static getUnmetConditions(conditions: GateCondition[]): GateCondition[] {
    return conditions.filter(c => !c.met);
  }
}
