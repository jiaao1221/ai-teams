import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { workflows, workflowNodes, workflowEdges } from "../schema";

interface CreateWorkflowInput {
  projectId: string;
  template?: string;
}

interface AddNodeInput {
  type: "phase" | "task" | "gate";
  positionX: number;
  positionY: number;
  data: Record<string, unknown>;
}

interface AddEdgeInput {
  source: string;
  target: string;
  type: "sequence" | "conditional" | "loop";
  condition?: string;
}

export class WorkflowRepository {
  constructor(private db: DB) {}

  create(input: CreateWorkflowInput) {
    const id = uuid();
    this.db.insert(workflows).values({
      id,
      projectId: input.projectId,
      status: "idle",
      template: input.template || null,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(workflows).where(eq(workflows.id, id)).get();
  }

  findByIdWithGraph(id: string) {
    const wf = this.findById(id);
    if (!wf) return undefined;
    const nodes = this.db.select().from(workflowNodes).where(eq(workflowNodes.workflowId, id)).all();
    const edges = this.db.select().from(workflowEdges).where(eq(workflowEdges.workflowId, id)).all();
    return { ...wf, nodes, edges };
  }

  addNode(workflowId: string, input: AddNodeInput) {
    const id = uuid();
    this.db.insert(workflowNodes).values({
      id,
      workflowId,
      type: input.type,
      positionX: input.positionX,
      positionY: input.positionY,
      data: input.data,
    }).run();
    return this.db.select().from(workflowNodes).where(eq(workflowNodes.id, id)).get()!;
  }

  addEdge(workflowId: string, input: AddEdgeInput) {
    const id = uuid();
    this.db.insert(workflowEdges).values({
      id,
      workflowId,
      source: input.source,
      target: input.target,
      type: input.type,
      condition: input.condition || null,
    }).run();
    return this.db.select().from(workflowEdges).where(eq(workflowEdges.id, id)).get()!;
  }

  updateStatus(id: string, status: "idle" | "running" | "paused" | "completed" | "failed") {
    this.db.update(workflows).set({ status }).where(eq(workflows.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(workflowEdges).where(eq(workflowEdges.workflowId, id)).run();
    this.db.delete(workflowNodes).where(eq(workflowNodes.workflowId, id)).run();
    this.db.delete(workflows).where(eq(workflows.id, id)).run();
  }
}
