import { eq, and } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { gates } from "../schema";

interface CreateGateInput {
  workflowId: string;
  name: string;
  type: "auto" | "human" | "hybrid";
  fromPhase: string;
  toPhase: string;
  conditions: unknown[];
}

export class GateRepository {
  constructor(private db: DB) {}

  create(input: CreateGateInput) {
    const id = uuid();
    this.db.insert(gates).values({
      id,
      workflowId: input.workflowId,
      name: input.name,
      type: input.type,
      fromPhase: input.fromPhase,
      toPhase: input.toPhase,
      conditions: input.conditions,
      status: "pending",
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(gates).where(eq(gates.id, id)).get();
  }

  findByWorkflow(workflowId: string) {
    return this.db.select().from(gates).where(eq(gates.workflowId, workflowId)).all();
  }

  updateStatus(id: string, status: "pending" | "passed" | "failed" | "waiting_human") {
    this.db.update(gates).set({ status }).where(eq(gates.id, id)).run();
    return this.findById(id)!;
  }

  updateConditions(id: string, conditions: unknown[]) {
    this.db.update(gates).set({ conditions }).where(eq(gates.id, id)).run();
    return this.findById(id)!;
  }

  updateRetryState(id: string, retryState: string) {
    this.db.update(gates).set({ retryState }).where(eq(gates.id, id)).run();
    return this.findById(id)!;
  }

  deleteByWorkflow(workflowId: string) {
    this.db.delete(gates).where(eq(gates.workflowId, workflowId)).run();
  }

  updateEvalResult(id: string, evalResult: unknown) {
    this.db.update(gates).set({ evalResult: JSON.stringify(evalResult) }).where(eq(gates.id, id)).run();
    return this.findById(id)!;
  }

  updateHumanDecision(id: string, decision: "approved" | "rejected", feedback?: string) {
    this.db.update(gates).set({ humanDecision: decision, humanFeedback: feedback ?? null }).where(eq(gates.id, id)).run();
    return this.findById(id)!;
  }

  findWaitingHuman(workflowId: string) {
    return this.db.select().from(gates)
      .where(and(eq(gates.workflowId, workflowId), eq(gates.status, "waiting_human")))
      .all();
  }
}
