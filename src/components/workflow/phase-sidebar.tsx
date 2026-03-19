"use client";

const PHASES = [
  { key: "brainstorming", label: "Brainstorming", icon: "💡" },
  { key: "planning", label: "Planning", icon: "📋" },
  { key: "implementing", label: "Implementing", icon: "⚙️" },
  { key: "finishing", label: "Finishing", icon: "✅" },
];

interface Props {
  currentPhase: string;
  gates: Array<{ name: string; status: string }>;
  artifacts: Array<{ name: string; type: string }>;
}

export function PhaseSidebar({ currentPhase, gates, artifacts }: Props) {
  return (
    <div className="w-52 bg-slate-950 border-r border-slate-800 p-3 overflow-y-auto">
      <div className="text-xs uppercase text-slate-500 tracking-wider mb-2">Phases</div>
      {PHASES.map(p => {
        const idx = PHASES.findIndex(ph => ph.key === p.key);
        const currentIdx = PHASES.findIndex(ph => ph.key === currentPhase);
        const isCurrent = p.key === currentPhase;
        const isDone = idx < currentIdx;
        return (
          <div key={p.key} className={`mb-1 px-2 py-2 rounded text-xs ${
            isCurrent ? "bg-blue-950 border-l-2 border-blue-500 text-blue-300" :
            isDone ? "text-green-400" : "text-slate-600"
          }`}>
            {isDone ? "✅" : isCurrent ? "🔄" : "⏳"} {p.label}
          </div>
        );
      })}
      <div className="text-xs uppercase text-slate-500 tracking-wider mt-4 mb-2">Gates</div>
      {gates.map((g, i) => (
        <div key={i} className="text-xs text-slate-400 bg-slate-900 rounded px-2 py-1 mb-1">
          {g.status === "passed" ? "✅" : g.status === "waiting_human" ? "⏳" : "🔄"} {g.name}
        </div>
      ))}
      <div className="text-xs uppercase text-slate-500 tracking-wider mt-4 mb-2">Artifacts</div>
      {artifacts.map((a, i) => (
        <div key={i} className="text-xs text-slate-400 py-1 cursor-pointer hover:text-white">
          {a.type === "code" ? "💻" : "📄"} {a.name}
        </div>
      ))}
    </div>
  );
}
