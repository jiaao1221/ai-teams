"use client";

interface AgentInfo { id: string; name: string; status: string; currentTask?: string; model?: string; }
interface ActivityLog { time: string; message: string; type: "info" | "success" | "warning" | "error"; }
interface Props { agents: AgentInfo[]; logs: ActivityLog[]; }

export function AgentPanel({ agents, logs }: Props) {
  const statusColor: Record<string, string> = {
    idle: "bg-slate-400", running: "bg-green-500", waiting: "bg-yellow-500", error: "bg-red-500",
  };
  return (
    <div className="w-60 p-3 overflow-y-auto" style={{ background: 'var(--surface-1)', borderLeft: '1px solid var(--surface-3)' }}>
      <div className="text-[10px] uppercase tracking-wider font-medium mb-2" style={{ color: 'var(--text-muted)' }}>Agents</div>
      {agents.map(a => (
        <div key={a.id} className="rounded-md p-2 mb-2" style={{ background: 'var(--surface-2)', border: '1px solid var(--surface-3)' }}>
          <div className="flex justify-between items-center">
            <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>{a.name}</span>
            <span className={`text-[10px] text-white px-1.5 py-0.5 rounded ${statusColor[a.status] || "bg-slate-400"}`}>{a.status}</span>
          </div>
          {a.currentTask && <div className="text-[10px] mt-1" style={{ color: 'var(--text-secondary)' }}>{a.currentTask}</div>}
          {a.model && <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{a.model}</div>}
        </div>
      ))}
      <div className="text-[10px] uppercase tracking-wider font-medium mt-4 mb-2" style={{ color: 'var(--text-muted)' }}>Activity</div>
      <div className="space-y-1">
        {logs.slice(0, 20).map((log, i) => {
          const color = log.type === "success" ? "var(--success)" : log.type === "warning" ? "var(--warning)" : log.type === "error" ? "var(--error)" : "var(--text-secondary)";
          return <div key={i} className="text-[10px]" style={{ color }}><span style={{ color: 'var(--text-muted)' }}>{log.time}</span> {log.message}</div>;
        })}
      </div>
    </div>
  );
}
