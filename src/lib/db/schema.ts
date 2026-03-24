import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  phase: text("phase", { enum: ["brainstorming", "ui_design", "planning", "detailed_design", "implementing", "security_audit", "finishing", "delivery", "operations", "iteration"] }).notNull().default("brainstorming"),
  workflowId: text("workflow_id"),
  sandboxId: text("sandbox_id"),
  config: text("config", { mode: "json" }).notNull().default("{}"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const workflows = sqliteTable("workflows", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  status: text("status", { enum: ["idle", "running", "paused", "completed", "failed"] }).notNull().default("idle"),
  template: text("template"),
});

export const workflowNodes = sqliteTable("workflow_nodes", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  type: text("type", { enum: ["phase", "task", "gate"] }).notNull(),
  positionX: real("position_x").notNull().default(0),
  positionY: real("position_y").notNull().default(0),
  data: text("data", { mode: "json" }).notNull().default("{}"),
});

export const workflowEdges = sqliteTable("workflow_edges", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  source: text("source").notNull(),
  target: text("target").notNull(),
  type: text("type", { enum: ["sequence", "conditional", "loop"] }).notNull().default("sequence"),
  condition: text("condition"),
});

export const agents = sqliteTable("agents", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  systemPrompt: text("system_prompt").notNull().default(""),
  tools: text("tools", { mode: "json" }).notNull().default("[]"),
  llmConfig: text("llm_config", { mode: "json" }).notNull().default("{}"),
  status: text("status", { enum: ["idle", "running", "waiting", "error"] }).notNull().default("idle"),
  processId: integer("process_id"),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  agentId: text("agent_id").references(() => agents.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  steps: text("steps", { mode: "json" }).notNull().default("[]"),
  dependsOn: text("depends_on", { mode: "json" }).notNull().default("[]"),
  inputArtifacts: text("input_artifacts", { mode: "json" }).notNull().default("[]"),
  outputArtifacts: text("output_artifacts", { mode: "json" }).notNull().default("[]"),
  status: text("status", { enum: ["pending", "running", "reviewing", "completed", "failed"] }).notNull().default("pending"),
  reviews: text("reviews", { mode: "json" }).notNull().default("[]"),
});

export const artifacts = sqliteTable("artifacts", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  type: text("type", { enum: ["spec", "plan", "code", "test", "review", "report", "ui_design"] }).notNull(),
  name: text("name").notNull(),
  content: text("content").notNull().default(""),
  contentRef: text("content_ref"),
  producedBy: text("produced_by"),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
});

export const gates = sqliteTable("gates", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  name: text("name").notNull(),
  type: text("type", { enum: ["auto", "human", "hybrid"] }).notNull(),
  conditions: text("conditions", { mode: "json" }).notNull().default("[]"),
  status: text("status", { enum: ["pending", "passed", "failed", "waiting_human"] }).notNull().default("pending"),
  fromPhase: text("from_phase").notNull(),
  toPhase: text("to_phase").notNull(),
  retryState: text("retry_state"),
  evalResult: text("eval_result"),
  humanDecision: text("human_decision", { enum: ["approved", "rejected"] }),
  humanFeedback: text("human_feedback"),
});

export const workflowRuns = sqliteTable("workflow_runs", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  parentRunId: text("parent_run_id"),
  label: text("label"),
  status: text("status", { enum: ["running", "paused", "completed", "failed"] }).notNull().default("running"),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
});

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  agentId: text("agent_id").notNull().references(() => agents.id),
  targetAgentId: text("target_agent_id"),
  runId: text("run_id").notNull().references(() => workflowRuns.id),
  role: text("role", { enum: ["system", "assistant", "user", "tool"] }).notNull(),
  content: text("content").notNull(),
  toolCalls: text("tool_calls", { mode: "json" }),
  tokenCount: integer("token_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const workflowEvents = sqliteTable("workflow_events", {
  id: text("id").primaryKey(),
  workflowId: text("workflow_id").notNull().references(() => workflows.id),
  runId: text("run_id").references(() => workflowRuns.id),
  type: text("type").notNull(),
  payload: text("payload", { mode: "json" }).notNull().default("{}"),
  timestamp: text("timestamp").notNull(),
});

export const knowledgeBase = sqliteTable("knowledge_base", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  category: text("category", {
    enum: ["design_doc", "api_contract", "code_convention", "adr", "project_memory"]
  }).notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  tags: text("tags", { mode: "json" }).notNull().default("[]"),
  producedBy: text("produced_by"),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const parallelDevTasks = sqliteTable("parallel_dev_tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  workflowRunId: text("workflow_run_id").notNull().references(() => workflowRuns.id),
  taskId: text("task_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  targetFiles: text("target_files", { mode: "json" }).notNull().default("[]"),
  dependencies: text("dependencies", { mode: "json" }).notNull().default("[]"),
  requiredCapabilities: text("required_capabilities", { mode: "json" }).notNull().default("[]"),
  complexity: text("complexity", { enum: ["S", "M", "L", "XL"] }).notNull().default("M"),
  status: text("status", { enum: ["pending", "running", "reviewing", "completed", "failed"] }).notNull().default("pending"),
  assignedAgentId: text("assigned_agent_id"),
  worktreePath: text("worktree_path"),
  attempts: integer("attempts").notNull().default(0),
  maxRetries: integer("max_retries").notNull().default(2),
  reviewResult: text("review_result"),
  errorMessage: text("error_message"),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
  createdAt: text("created_at").notNull(),
});
