"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

interface Project {
  id: string;
  name: string;
  description: string;
  phase: string;
  createdAt: string;
}

export default function HomePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState("");

  useEffect(() => {
    fetch("/api/projects").then(r => r.json()).then(setProjects);
  }, []);

  const createProject = async () => {
    if (!name.trim()) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description: "" }),
    });
    const project = await res.json();
    setProjects(prev => [...prev, project]);
    setName("");
  };

  return (
    <div className="flex-1 p-8 max-w-4xl mx-auto w-full">
      <h1 className="text-2xl font-bold mb-6">Projects</h1>
      <div className="flex gap-2 mb-6">
        <input value={name} onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === "Enter" && createProject()}
          placeholder="New project name..."
          className="flex-1 bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm" />
        <button onClick={createProject} className="bg-blue-600 text-white px-4 py-2 rounded text-sm">Create</button>
      </div>
      <div className="space-y-2">
        {projects.map(p => (
          <Link key={p.id} href={`/project/${p.id}`}
            className="block bg-slate-900 border border-slate-800 rounded-lg p-4 hover:border-blue-500 transition">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="font-medium">{p.name}</h2>
                <p className="text-xs text-slate-500 mt-1">{p.description || "No description"}</p>
              </div>
              <span className="text-xs bg-slate-800 px-2 py-1 rounded">{p.phase}</span>
            </div>
          </Link>
        ))}
        {projects.length === 0 && (
          <p className="text-slate-500 text-center py-8">No projects yet. Create one to get started.</p>
        )}
      </div>
    </div>
  );
}
