"use client";

const PHASES = [
  { key: "brainstorming", label: "需求规格", icon: "📝" },
  { key: "ui_design", label: "UI 设计", icon: "🎨" },
  { key: "planning", label: "架构设计", icon: "🏗️" },
  { key: "detailed_design", label: "详细设计", icon: "📐" },
  { key: "implementing", label: "开发", icon: "⚙️" },
  { key: "security_audit", label: "安全审计", icon: "🔒" },
  { key: "finishing", label: "集成验证", icon: "🧪" },
  { key: "delivery", label: "交付部署", icon: "🚀" },
  { key: "operations", label: "持续运营", icon: "📊" },
  { key: "iteration", label: "版本迭代", icon: "🔄" },
];

interface Artifact { id: string; type: string; name: string; content?: string; createdAt: string; }
interface Gate { id?: string; name: string; status: string; fromPhase?: string; toPhase?: string; evalResult?: unknown; }

const PHASE_LABELS: Record<string, string> = {
  brainstorming: "需求规格",
  ui_design: "UI 设计",
  planning: "架构设计",
  detailed_design: "详细设计",
  implementing: "开发",
  security_audit: "安全审计",
  finishing: "集成验证",
  delivery: "交付部署",
  operations: "持续运营",
  iteration: "版本迭代",
};

function gateDisplayName(gate: Gate): string {
  if (gate.fromPhase && gate.toPhase) {
    const from = PHASE_LABELS[gate.fromPhase] || gate.fromPhase;
    const to = PHASE_LABELS[gate.toPhase] || gate.toPhase;
    return `${from} → ${to}`;
  }
  return gate.name;
}

interface Props {
  currentPhase: string;
  gates: Gate[];
  artifacts: Artifact[];
  onArtifactClick?: (artifact: Artifact) => void;
  onGateClick?: (gate: Gate) => void;
}

export function PhaseSidebar({ currentPhase, gates, artifacts, onArtifactClick, onGateClick }: Props) {
  const currentIdx = PHASES.findIndex(ph => ph.key === currentPhase);

  return (
    <div
      className="w-56 p-4 overflow-y-auto shrink-0"
      style={{ background: 'var(--surface-0)', borderRight: '1px solid var(--border)' }}
    >
      {/* Phases */}
      <div className="text-[10px] uppercase tracking-widest font-medium mb-3" style={{ color: 'var(--text-muted)' }}>
        阶段
      </div>
      <div className="space-y-1 mb-6">
        {PHASES.map((p, idx) => {
          const isCurrent = p.key === currentPhase;
          const isDone = idx < currentIdx;
          return (
            <div
              key={p.key}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-all"
              style={{
                background: isCurrent ? 'var(--accent-glow)' : 'transparent',
                borderLeft: isCurrent ? '2px solid var(--accent)' : '2px solid transparent',
                color: isCurrent ? 'var(--accent)' : isDone ? 'var(--success)' : 'var(--text-muted)',
              }}
            >
              <span style={{ fontSize: 14 }}>{isDone ? "✓" : p.icon}</span>
              <span className="font-medium">{p.label}</span>
            </div>
          );
        })}
      </div>

      {/* Gates */}
      <div className="text-[10px] uppercase tracking-widest font-medium mb-3" style={{ color: 'var(--text-muted)' }}>
        门禁
      </div>
      <div className="space-y-1 mb-6">
        {gates.length === 0 ? (
          <p className="text-[11px] px-3" style={{ color: 'var(--text-muted)' }}>自动通过</p>
        ) : (
          gates.map((g, i) => {
            const gateColor = g.status === "passed" ? 'var(--success)' : g.status === "waiting_human" ? 'var(--warning)' : 'var(--text-muted)';
            const isClickable = g.status === "waiting_human" && onGateClick;
            return (
              <div
                key={i}
                className={`flex items-center gap-2 px-3 py-1.5 rounded text-[11px] ${isClickable ? "cursor-pointer" : ""}`}
                style={{ color: gateColor }}
                onClick={isClickable ? () => onGateClick(g) : undefined}
                onMouseEnter={isClickable ? (e) => { e.currentTarget.style.background = 'var(--surface-2)'; } : undefined}
                onMouseLeave={isClickable ? (e) => { e.currentTarget.style.background = 'transparent'; } : undefined}
              >
                <span>{g.status === "passed" ? "✓" : g.status === "waiting_human" ? "⏳" : "○"}</span>
                <span>{gateDisplayName(g)}</span>
                {isClickable && <span className="ml-auto text-[10px]">点击审批</span>}
              </div>
            );
          })
        )}
      </div>

      {/* Artifacts */}
      <div className="text-[10px] uppercase tracking-widest font-medium mb-3" style={{ color: 'var(--text-muted)' }}>
        产出物
      </div>
      <div className="space-y-1">
        {artifacts.length === 0 ? (
          <p className="text-[11px] px-3" style={{ color: 'var(--text-muted)' }}>暂无产出物</p>
        ) : (
          artifacts.map((a, i) => (
            <button
              key={i}
              onClick={() => onArtifactClick?.(a)}
              className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded text-[11px] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
              onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent)'; e.currentTarget.style.background = 'var(--surface-2)'; }}
              onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.background = 'transparent'; }}
            >
              <span>{a.type === "code" ? "💻" : a.type === "spec" ? "📝" : a.type === "plan" ? "📋" : a.type === "review" ? "🔍" : a.type === "test" ? "🧪" : "📄"}</span>
              <span className="truncate">{a.name}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
