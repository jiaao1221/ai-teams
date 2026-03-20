"use client";
import { Handle, Position } from "@xyflow/react";

interface GateNodeData {
  label: string;
  status: "pending" | "passed" | "failed" | "waiting_human";
  gateId?: string;
  onGateClick?: (gateId: string) => void;
}

export function GateNode({ data }: { data: GateNodeData }) {
  const colors: Record<string, string> = {
    pending: "border-slate-600 bg-slate-800",
    passed: "border-green-500 bg-green-950",
    failed: "border-red-500 bg-red-950",
    waiting_human: "border-yellow-500 bg-yellow-950",
  };
  const isClickable = data.status === "waiting_human" && data.gateId && data.onGateClick;
  return (
    <div
      className={`px-3 py-2 rounded border-2 text-center ${colors[data.status]} ${isClickable ? "cursor-pointer hover:brightness-125" : ""}`}
      onClick={isClickable ? () => data.onGateClick!(data.gateId!) : undefined}
    >
      <Handle type="target" position={Position.Top} className="!bg-slate-500" />
      <div className="text-[10px]">🚧 {data.label}</div>
      {isClickable && <div className="text-[9px] text-yellow-400 mt-0.5">点击审批</div>}
      <Handle type="source" position={Position.Bottom} className="!bg-slate-500" />
    </div>
  );
}
