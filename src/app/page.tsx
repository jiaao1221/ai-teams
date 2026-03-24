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

const PHASE_LABELS: Record<string, string> = {
  discovery: "产品发现",
  brainstorming: "需求规格",
  planning: "架构设计",
  detailed_design: "详细设计",
  implementing: "开发中",
  security_audit: "安全审计",
  finishing: "集成验证",
  delivery: "交付部署",
  operations: "持续运营",
  iteration: "版本迭代",
};

const PHASE_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  discovery:     { bg: "rgba(168, 85, 247, 0.08)",  text: "#7c3aed", dot: "#7c3aed" },
  brainstorming: { bg: "rgba(217, 119, 6, 0.08)",   text: "#b45309", dot: "#b45309" },
  planning:      { bg: "rgba(37, 99, 235, 0.08)",   text: "#1d4ed8", dot: "#1d4ed8" },
  detailed_design:{ bg: "rgba(79, 70, 229, 0.08)",  text: "#4338ca", dot: "#4338ca" },
  implementing:  { bg: "rgba(22, 163, 148, 0.08)",  text: "#0f766e", dot: "#0f766e" },
  security_audit:{ bg: "rgba(234, 88, 12, 0.08)",   text: "#c2410c", dot: "#c2410c" },
  finishing:     { bg: "rgba(22, 163, 74, 0.08)",   text: "#15803d", dot: "#15803d" },
  delivery:      { bg: "rgba(2, 132, 199, 0.08)",   text: "#0369a1", dot: "#0369a1" },
  operations:    { bg: "rgba(219, 39, 119, 0.08)",  text: "#be185d", dot: "#be185d" },
  iteration:     { bg: "rgba(101, 163, 13, 0.08)",  text: "#4d7c0f", dot: "#4d7c0f" },
};

export default function HomePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/projects")
      .then(r => {
        if (!r.ok) throw new Error("加载项目列表失败");
        return r.json();
      })
      .then(data => {
        const sorted = data.sort((a: Project, b: Project) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setProjects(sorted);
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const createProject = async () => {
    if (!name.trim()) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), description: description.trim() }),
      });
      if (!res.ok) throw new Error("创建项目失败");
      const project = await res.json();
      setProjects(prev => [project, ...prev]);
      setName("");
      setDescription("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "未知错误");
    } finally {
      setCreating(false);
    }
  };

  const deleteProject = async (id: string) => {
    try {
      const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除失败");
      setProjects(prev => prev.filter(p => p.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
    setDeleteConfirm(null);
  };

  // Debug: log state changes
  useEffect(() => {
    console.log("Name changed:", name, "Button disabled:", creating || !name.trim());
  }, [name, creating]);

  return (
    <div className="flex-1 p-8 max-w-3xl mx-auto w-full animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          项目
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
          创建和管理你的 AI 工作流项目
        </p>
      </div>

      {/* Create form */}
      <div className="card p-4 mb-6">
        <div className="flex gap-3 mb-3">
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === "Enter" && !creating && name.trim() && createProject()}
            placeholder="项目名称..."
            className="input flex-1"
            disabled={creating}
            autoFocus
          />
          <button
            onClick={createProject}
            disabled={creating || !name.trim()}
            className="btn btn-primary whitespace-nowrap"
          >
            {creating ? "创建中..." : "创建项目"}
          </button>
        </div>
        <textarea
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="项目描述（可选，将作为工作流的输入上下文）..."
          className="input"
          style={{ fontSize: '13px', minHeight: '60px', resize: 'vertical' }}
          disabled={creating}
          rows={2}
        />
      </div>

      {error && (
        <div
          className="mb-4 px-4 py-3 rounded-lg text-sm animate-fade-in"
          style={{ background: 'rgba(248, 113, 113, 0.1)', color: 'var(--error)', border: '1px solid rgba(248, 113, 113, 0.2)' }}
        >
          {error}
          <button onClick={() => setError("")} className="ml-2 opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Project list */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="skeleton" style={{ height: '72px' }} />
          ))}
        </div>
      ) : (
        <div className="space-y-2 stagger-children">
          {projects.map(p => {
            const colors = PHASE_COLORS[p.phase] || PHASE_COLORS.brainstorming;
            return (
              <div key={p.id} className="group relative">
                <Link
                  href={`/project/${p.id}`}
                  className="card card-interactive block p-4"
                >
                  <div className="flex justify-between items-center">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-medium text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                        {p.name}
                      </h2>
                      <p className="text-xs mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
                        {p.description || "暂无描述"}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 ml-4 shrink-0">
                      <span
                        className="badge"
                        style={{ background: colors.bg, color: colors.text }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: colors.dot, display: 'inline-block' }} />
                        {PHASE_LABELS[p.phase] || p.phase}
                      </span>
                      <span className="text-xs" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {new Date(p.createdAt).toLocaleDateString('zh-CN')}
                      </span>
                    </div>
                  </div>
                </Link>
                {/* Delete button */}
                <button
                  onClick={e => { e.preventDefault(); e.stopPropagation(); setDeleteConfirm(p.id); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 opacity-40 hover:opacity-100 transition-opacity text-xs p-1.5 rounded"
                  style={{ color: 'var(--error)' }}
                  title="删除项目"
                >
                  ✕
                </button>
              </div>
            );
          })}
          {projects.length === 0 && (
            <div className="text-center py-16 animate-fade-in">
              <div className="text-4xl mb-3 opacity-30">📂</div>
              <p style={{ color: 'var(--text-muted)' }}>还没有项目，创建一个开始吧</p>
            </div>
          )}
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteConfirm && (
        <div className="modal-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <h3 className="font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>确认删除</h3>
            <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
              删除后无法恢复，关联的工作流和产出物也会被清除。
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => deleteProject(deleteConfirm)}
                className="btn"
                style={{ background: 'var(--error)', color: 'white' }}
              >
                确认删除
              </button>
              <button onClick={() => setDeleteConfirm(null)} className="btn btn-ghost">取消</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
