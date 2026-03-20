"use client";
import { Handle, Position } from "@xyflow/react";

interface PhaseNodeData {
  label: string;
  phase: string;
  status: "pending" | "active" | "completed" | "paused";
}

const STATUS_STYLES: Record<string, { border: string; bg: string; shadow?: string }> = {
  pending:   { border: "var(--surface-4)",  bg: "var(--surface-2)" },
  active:    { border: "#16a394",            bg: "#f0faf9",          shadow: "0 0 0 3px rgba(22,163,148,0.15)" },
  completed: { border: "var(--success)",     bg: "#f0fdf4" },
  paused:    { border: "var(--warning)",     bg: "#fffbeb",          shadow: "0 0 0 3px rgba(217,119,6,0.15)" },
};

const STATUS_TEXT: Record<string, string> = {
  pending: "var(--text-muted)",
  active: "#16a394",
  completed: "var(--success)",
  paused: "var(--warning)",
};

export function PhaseNode({ data }: { data: PhaseNodeData }) {
  const s = STATUS_STYLES[data.status] || STATUS_STYLES.pending;
  return (
    <div
      className="px-4 py-3 rounded-lg min-w-[120px] text-center"
      style={{
        border: `2px solid ${s.border}`,
        background: s.bg,
        boxShadow: s.shadow,
      }}
    >
      <Handle type="target" position={Position.Top} style={{ background: 'var(--surface-4)' }} />
      <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>{data.label}</div>
      <div className="text-[10px] mt-1" style={{ color: STATUS_TEXT[data.status] }}>{data.status}</div>
      <Handle type="source" position={Position.Bottom} style={{ background: 'var(--surface-4)' }} />
    </div>
  );
}
