"use client";
import { Handle, Position } from "@xyflow/react";

interface GateNodeData {
  label: string;
  status: "pending" | "passed" | "failed" | "waiting_human";
  gateId?: string;
  onGateClick?: (gateId: string) => void;
}

const STATUS_STYLES: Record<string, { border: string; bg: string }> = {
  pending:       { border: "var(--surface-4)", bg: "var(--surface-2)" },
  passed:        { border: "var(--success)",   bg: "#f0fdf4" },
  failed:        { border: "var(--error)",     bg: "#fef2f2" },
  waiting_human: { border: "var(--warning)",   bg: "#fffbeb" },
};

export function GateNode({ data }: { data: GateNodeData }) {
  const s = STATUS_STYLES[data.status] || STATUS_STYLES.pending;
  const isClickable = data.status === "waiting_human" && data.gateId && data.onGateClick;
  return (
    <div
      className={`px-3 py-2 rounded text-center${isClickable ? " cursor-pointer" : ""}`}
      style={{ border: `2px solid ${s.border}`, background: s.bg }}
      onClick={isClickable ? () => data.onGateClick!(data.gateId!) : undefined}
    >
      <Handle type="target" position={Position.Top} style={{ background: 'var(--surface-4)' }} />
      <div className="text-[10px]" style={{ color: 'var(--text-primary)' }}>🚧 {data.label}</div>
      {isClickable && <div className="text-[9px] mt-0.5" style={{ color: 'var(--warning)' }}>点击审批</div>}
      <Handle type="source" position={Position.Bottom} style={{ background: 'var(--surface-4)' }} />
    </div>
  );
}
