"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PhaseSidebar } from "@/components/workflow/phase-sidebar";
import { AgentPanel } from "@/components/workflow/agent-panel";

interface Project { id: string; name: string; phase: string; }

export default function ProjectPage() {
  const params = useParams();
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    if (params.id) {
      fetch(`/api/projects/${params.id}`).then(r => r.json()).then(setProject);
    }
  }, [params.id]);

  if (!project) return <div className="flex-1 flex items-center justify-center text-slate-500">Loading...</div>;

  return (
    <div className="flex-1 flex">
      <PhaseSidebar currentPhase={project.phase} gates={[]} artifacts={[]} />
      <div className="flex-1 bg-slate-900 relative">
        <div className="absolute top-2 left-2 flex gap-1 z-10">
          <button className="text-xs bg-slate-800 text-blue-400 px-2 py-1 rounded border border-blue-600">Canvas</button>
          <button className="text-xs bg-slate-800 text-slate-400 px-2 py-1 rounded">Chat</button>
          <button className="text-xs bg-slate-800 text-slate-400 px-2 py-1 rounded">Monitor</button>
        </div>
        <div className="flex items-center justify-center h-full text-slate-600">
          Workflow Canvas — {project.name}
        </div>
      </div>
      <AgentPanel agents={[]} logs={[]} />
    </div>
  );
}
