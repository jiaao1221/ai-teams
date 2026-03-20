import { DB } from "@/lib/db";
import { GateRepository } from "@/lib/db/repositories/gate";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";

export function getPausedGateContext(db: DB, workflowId: string) {
  const waitingGates = new GateRepository(db).findWaitingHuman(workflowId);
  const gate = waitingGates[0] ?? null;
  const run = new WorkflowRunRepository(db).findLatestByWorkflow(workflowId);
  return gate && run ? { gate, run } : null;
}

export function getPausedGateById(db: DB, gateId: string) {
  const gateRepo = new GateRepository(db);
  return gateRepo.findById(gateId);
}
