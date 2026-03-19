"use client";
import { useEffect, useState, useCallback } from "react";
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

  const fetchProject = useCallback(async () => {
    if (!params.id) return;
    const res = await fetch(`/api/projects/${params.id}`);
    if (res.ok) {
      const p = await res.json();
      setProject(p);
      return p;
    }
  }, [params.id]);

  const fetchArtifacts = useCallback(async () => {
    if (!params.id) return;
    const res = await fetch(`/api/projects/${params.id}/artifacts`);
    if (res.ok) setArtifacts(await res.json());
  }, [params.id]);

  const fetchWorkflowStatus = useCallback(async (wfId: string) => {
    // Note: GET /api/workflows/[id] returns full graph (nodes+edges). Acceptable for now;
    // optimize later with a lightweight /status endpoint if polling becomes a bottleneck.
    const res = await fetch(`/api/workflows/${wfId}`);
    if (res.ok) {
      const wf: Workflow = await res.json();
      setWorkflowStatus(wf.status);
      return wf.status;
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchProject();
    fetchArtifacts();
  }, [fetchProject, fetchArtifacts]);

  // Polling every 3s while workflow is running
  useEffect(() => {
    if (!project?.workflowId) return;
    if (workflowStatus === "completed" || workflowStatus === "failed") return;

    const interval = setInterval(async () => {
      const p = await fetchProject();
      await fetchArtifacts();
      if (p?.workflowId) {
        const status = await fetchWorkflowStatus(p.workflowId);
        if (status === "completed" || status === "failed") {
          clearInterval(interval);
        }
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [project?.workflowId, workflowStatus, fetchProject, fetchArtifacts, fetchWorkflowStatus]);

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
        <WorkflowCanvas currentPhase={project.phase} />
      </div>
      <AgentPanel agents={[]} logs={[]} />
    </div>
  );
}
