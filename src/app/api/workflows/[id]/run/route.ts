import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { getDb } from "@/lib/db";
import { WorkflowRunRepository } from "@/lib/db/repositories/workflow-run";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";
import { TaskRepository } from "@/lib/db/repositories/task";
import { ArtifactRepository } from "@/lib/db/repositories/artifact";
import { GateRepository } from "@/lib/db/repositories/gate";
import { AgentRepository } from "@/lib/db/repositories/agent";
import { ProjectRepository } from "@/lib/db/repositories/project";
import { EventRepository } from "@/lib/db/repositories/event";
import { WorkflowEngine } from "@/lib/orchestrator/engine";
import { PhaseGraph } from "@/lib/orchestrator/phase-graph";

export const runtime = "nodejs";
export const maxDuration = 300;

// Load .env.local eagerly
try {
  const envContent = readFileSync(join(process.cwd(), ".env.local"), "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (value && !process.env[key]) process.env[key] = value;
  }
} catch {}

const PHASE_ORDER = ["brainstorming", "planning", "implementing", "finishing"] as const;
const PHASE_ARTIFACT_TYPE: Record<string, string> = {
  brainstorming: "spec", planning: "plan", implementing: "code", finishing: "report",
};
const PHASE_TASK_DESC: Record<string, string> = {
  brainstorming: "Based on the project description, generate a concise requirements specification. Focus on key features, constraints, and success criteria.",
  planning: "Based on the requirements specification, create an implementation plan. Include architecture decisions, task breakdown, and technology choices.",
  implementing: "Based on the implementation plan, generate the core code. Focus on the main functionality described in the plan.",
  finishing: "Generate a summary report of the project. Include what was built, key decisions made, and any remaining work.",
};
const PHASE_LABELS: Record<string, string> = {
  brainstorming: "头脑风暴", planning: "规划", implementing: "开发", finishing: "收尾",
};

async function callLLM(apiKey: string, baseUrl: string, model: string, systemPrompt: string, userContent: string, temperature: number, maxTokens: number): Promise<string> {
  const res = await fetch(`${baseUrl}/v1/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: maxTokens, temperature, system: systemPrompt, messages: [{ role: "user", content: userContent }] }),
  });
  if (!res.ok) throw new Error(`LLM API error ${res.status}: ${await res.text()}`);
  const data = await res.json() as { content: Array<{ type: string; text?: string }> };
  return data.content.filter(b => b.type === "text").map(b => b.text || "").join("");
}

function buildDefaultGraph(): PhaseGraph {
  const graph = new PhaseGraph()
  graph.addSequence([
    'discovery', 'brainstorming', 'planning', 'detailed_design',
    'implementing', 'security_audit', 'finishing',
  ])
  graph.addConditionalEdge('security_audit', 'implementing', 'security_failed')
  return graph
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const wfRepo = new WorkflowRepository(db);
  const wf = wfRepo.findById(id);
  if (!wf) return NextResponse.json({ error: "工作流不存在" }, { status: 404 });

  if (wf.status === "running") {
    const runRepo = new WorkflowRunRepository(db);
    const runs = runRepo.findByProject(wf.projectId);
    const activeRun = runs.find(r => r.status === "running");
    if (activeRun && (Date.now() - new Date(activeRun.startedAt).getTime()) < 180000) {
      return NextResponse.json({ error: "工作流正在运行中，请等待完成后再试" }, { status: 409 });
    }
    if (activeRun) runRepo.complete(activeRun.id, "failed");
  }

  // Clean up
  new TaskRepository(db).deleteByWorkflow(id);
  new ArtifactRepository(db).deleteByProject(wf.projectId);
  new GateRepository(db).deleteByWorkflow(id);
  wfRepo.updateStatus(id, "idle");
  new ProjectRepository(db).update(wf.projectId, { phase: "brainstorming" });

  const run = new WorkflowRunRepository(db).create({ projectId: wf.projectId, workflowId: id });
  const eventRepo = new EventRepository(db);
  const projectRepo = new ProjectRepository(db);
  const artifactRepo = new ArtifactRepository(db);
  const agentRepo = new AgentRepository(db);
  const engine = new WorkflowEngine(id, buildDefaultGraph());

  const apiKey = process.env.ANTHROPIC_API_KEY;
  const baseUrl = process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com";
  if (!apiKey) {
    new WorkflowRunRepository(db).complete(run.id, "failed");
    wfRepo.updateStatus(id, "failed");
    return NextResponse.json({ error: "ANTHROPIC_API_KEY 未配置" }, { status: 500 });
  }

  // Get agent config
  const agent = agentRepo.findAll().find(a => a.status === "idle");
  if (!agent) {
    new WorkflowRunRepository(db).complete(run.id, "failed");
    wfRepo.updateStatus(id, "failed");
    return NextResponse.json({ error: "没有可用的 Agent" }, { status: 500 });
  }

  const llmConfig = (agent.llmConfig as { model: string; temperature: number; maxTokens: number }) || {
    model: "claude-sonnet-4-6", temperature: 0.7, maxTokens: 4096,
  };
  const systemPrompt = agent.systemPrompt || "You are a helpful AI assistant. Keep responses concise.";

  // Run all phases synchronously in this request
  engine.start();
  wfRepo.updateStatus(id, "running");
  eventRepo.append({ workflowId: id, runId: run.id, type: "workflow_started", payload: { message: "工作流开始运行" } });

  let previousContent = "";
  const project = projectRepo.findById(wf.projectId);
  const projectDesc = project?.description || project?.name || "Software project";

  try {
    for (const phase of PHASE_ORDER) {
      const label = PHASE_LABELS[phase];
      eventRepo.append({ workflowId: id, runId: run.id, type: "phase_started", payload: { message: `阶段「${label}」开始` } });
      projectRepo.update(wf.projectId, { phase });

      const context = phase === "brainstorming" ? `Project: ${projectDesc}` : previousContent;
      const userContent = context ? `Context from previous phase:\n${context}\n\nTask: ${PHASE_TASK_DESC[phase]}` : PHASE_TASK_DESC[phase];

      agentRepo.updateStatus(agent.id, "running");
      eventRepo.append({ workflowId: id, runId: run.id, type: "task_running", payload: { message: `正在执行「${label}」任务...` } });

      const result = await callLLM(apiKey, baseUrl, llmConfig.model, systemPrompt, userContent, llmConfig.temperature, llmConfig.maxTokens);
      previousContent = result;

      agentRepo.updateStatus(agent.id, "idle");
      artifactRepo.create({ projectId: wf.projectId, type: PHASE_ARTIFACT_TYPE[phase] as "spec" | "plan" | "code" | "report", name: `${phase}-output`, content: result, producedBy: agent.id });
      eventRepo.append({ workflowId: id, runId: run.id, type: "artifact_created", payload: { message: `「${label}」产出物已生成` } });

      if (phase !== "finishing") {
        engine.passGate(phase);
        eventRepo.append({ workflowId: id, runId: run.id, type: "gate_passed", payload: { message: `「${label}」门禁已通过` } });
      }
      eventRepo.append({ workflowId: id, runId: run.id, type: "phase_completed", payload: { message: `阶段「${label}」完成` } });
    }

    engine.complete();
    wfRepo.updateStatus(id, "completed");
    new WorkflowRunRepository(db).complete(run.id, "completed");
    eventRepo.append({ workflowId: id, runId: run.id, type: "workflow_completed", payload: { message: "工作流运行完成" } });

    return NextResponse.json(new WorkflowRunRepository(db).findById(run.id), { status: 201 });
  } catch (err) {
    engine.fail(String(err));
    wfRepo.updateStatus(id, "failed");
    new WorkflowRunRepository(db).complete(run.id, "failed");
    eventRepo.append({ workflowId: id, runId: run.id, type: "workflow_failed", payload: { message: `工作流失败: ${String(err)}` } });
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
