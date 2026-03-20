"use client";
import { Handle, Position } from "@xyflow/react";

interface PhaseNodeData {
  label: string;
  phase: string;
  status: "pending" | "active" | "completed" | "paused";
}

export function PhaseNode({ data }: { data: PhaseNodeData }) {
  const colors: Record<string, string> = {
    pending: "border-slate-600 bg-slate-800",
    active: "border-blue-500 bg-blue-950 shadow-lg shadow-blue-500/20",
    completed: "border-green-600 bg-green-950 opacity-70",
    paused: "border-yellow-500 bg-yellow-950 shadow-lg shadow-yellow-500/20",
  };
  return (
    <div className={`px-4 py-3 rounded-lg border-2 min-w-[120px] text-center ${colors[data.status]}`}>
      <Handle type="target" position={Position.Top} className="!bg-slate-500" />
      <div className="text-xs font-bold">{data.label}</div>
      <div className="text-[10px] text-slate-400 mt-1">{data.status}</div>
      <Handle type="source" position={Position.Bottom} className="!bg-slate-500" />
    </div>
  );
}
