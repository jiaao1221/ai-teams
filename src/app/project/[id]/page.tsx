"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PhaseSidebar } from "@/components/workflow/phase-sidebar";
import { AgentPanel } from "@/components/workflow/agent-panel";
import { WorkflowCanvas } from "@/components/workflow/canvas";

interface Project { id: string; name: string; phase: string; workflowId: string | null; }
interface Artifact { id: string; type: string; name: string; createdAt: string; }
interface Workflow { id: string; status: string; }

export default function ProjectPage() {
  const params = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [workflowStatus, setWorkflowStatus] = useState<string>("idle");
  const [running, setRunning] = useState(false);

  const startWorkflow = async () => {
    if (!project?.workflowId || running) return;
    setRunning(true);
    // Ensure at least one agent exists
    const agentsRes = await fetch("/api/agents");
    const agents = agentsRes.ok ? await agentsRes.json() : [];
    if (agents.length === 0) {
      await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Default Agent", role: "developer",
          systemPrompt: "You are a helpful AI assistant. Keep responses concise.",
          llmConfig: { provider: "anthropic", model: "claude-sonnet-4-6", temperature: 0.7, maxTokens: 1024 },
          tools: [],
        }),
      });
    }
    const res = await fetch(`/api/workflows/${project.workflowId}/run`, { method: "POST" });
    if (res.ok) {
      setWorkflowStatus("running");
    } else {
      setRunning(false);
    }
  };
  // Initial load
  useEffect(() => {
    if (!params.id) return;
    const id = params.id;
    const load = async () => {
      const [pRes, aRes] = await Promise.all([
        fetch(`/api/projects/${id}`),
        fetch(`/api/projects/${id}/artifacts`),
      ]);
      if (pRes.ok) setProject(await pRes.json());
      if (aRes.ok) setArtifacts(await aRes.json());
    };
    load().catch(() => {});
  }, [params.id]);

  // Polling every 3s while workflow is running
  useEffect(() => {
    if (!project?.workflowId) return;
    if (workflowStatus === "completed" || workflowStatus === "failed") return;
    const id = params.id;
    const wfId = project.workflowId;

    const interval = setInterval(() => {
      // Note: GET /api/workflows/[id] returns full graph (nodes+edges). Acceptable for now;
      // optimize later with a lightweight /status endpoint if polling becomes a bottleneck.
      const poll = async () => {
        const [pRes, aRes, wfRes] = await Promise.all([
          fetch(`/api/projects/${id}`),
          fetch(`/api/projects/${id}/artifacts`),
          fetch(`/api/workflows/${wfId}`),
        ]);
        if (pRes.ok) setProject(await pRes.json());
        if (aRes.ok) setArtifacts(await aRes.json());
        if (wfRes.ok) {
          const wf: Workflow = await wfRes.json();
          setWorkflowStatus(wf.status);
          if (wf.status === "completed" || wf.status === "failed") {
            clearInterval(interval);
          }
        }
      };
      poll().catch(() => {});
    }, 3000);

    return () => clearInterval(interval);
  }, [project?.workflowId, workflowStatus, params.id]);

  if (!project) return <div className="flex-1 flex items-center justify-center text-slate-500">Loading...</div>;

  return (
    <div className="flex-1 flex">
      <PhaseSidebar currentPhase={project.phase} gates={[]} artifacts={artifacts} />
      <div className="flex-1 bg-slate-900 relative">
        <div className="absolute top-2 left-2 flex gap-1 z-10">
          <button className="text-xs bg-slate-800 text-blue-400 px-2 py-1 rounded border border-blue-600">Canvas</button>
          <button className="text-xs bg-slate-800 text-slate-400 px-2 py-1 rounded">Chat</button>
          <button className="text-xs bg-slate-800 text-slate-400 px-2 py-1 rounded">Monitor</button>
        </div>
        <div className="absolute top-2 right-2 flex gap-2 items-center z-10">
          {workflowStatus === "running" && (
            <span className="text-xs text-yellow-400 animate-pulse">运行中...</span>
          )}
          {workflowStatus === "completed" && (
            <span className="text-xs text-green-400">已完成</span>
          )}
          {workflowStatus === "failed" && (
            <span className="text-xs text-red-400">失败</span>
          )}
          <button
            onClick={startWorkflow}
            disabled={running || workflowStatus === "running" || workflowStatus === "completed"}
            className="text-xs bg-blue-600 text-white px-3 py-1 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-blue-500"
          >
            {workflowStatus === "running" ? "运行中" : workflowStatus === "completed" ? "已完成" : "运行工作流"}
          </button>
        </div>
        <WorkflowCanvas currentPhase={project.phase} />
      </div>
      <AgentPanel agents={[]} logs={[]} />
    </div>
  );
}
