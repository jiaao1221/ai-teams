"use client";

interface AgentInfo { id: string; name: string; status: string; currentTask?: string; model?: string; }
interface ActivityLog { time: string; message: string; type: "info" | "success" | "warning" | "error"; }
interface Props { agents: AgentInfo[]; logs: ActivityLog[]; }

export function AgentPanel({ agents, logs }: Props) {
  const statusColor: Record<string, string> = {
    idle: "bg-slate-600", running: "bg-green-600", waiting: "bg-yellow-600", error: "bg-red-600",
  };
  return (
    <div className="w-60 bg-slate-950 border-l border-slate-800 p-3 overflow-y-auto">
      <div className="text-xs uppercase text-slate-500 tracking-wider mb-2">Agents</div>
      {agents.map(a => (
        <div key={a.id} className="bg-slate-900 border border-slate-800 rounded-md p-2 mb-2">
          <div className="flex justify-between items-center">
            <span className="text-xs font-medium">{a.name}</span>
            <span className={`text-[10px] text-white px-1.5 py-0.5 rounded ${statusColor[a.status] || "bg-slate-600"}`}>{a.status}</span>
          </div>
          {a.currentTask && <div className="text-[10px] text-slate-400 mt-1">{a.currentTask}</div>}
          {a.model && <div className="text-[10px] text-slate-500 mt-0.5">{a.model}</div>}
        </div>
      ))}
      <div className="text-xs uppercase text-slate-500 tracking-wider mt-4 mb-2">Activity</div>
      <div className="space-y-1">
        {logs.slice(0, 20).map((log, i) => {
          const color = log.type === "success" ? "text-green-400" : log.type === "warning" ? "text-yellow-400" : log.type === "error" ? "text-red-400" : "text-slate-400";
          return <div key={i} className={`text-[10px] ${color}`}><span className="text-slate-600">{log.time}</span> {log.message}</div>;
        })}
      </div>
    </div>
  );
}
