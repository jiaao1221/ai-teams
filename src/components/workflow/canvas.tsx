"use client";
import { useMemo } from "react";
import { ReactFlow, Background, Controls, Node, Edge, BackgroundVariant } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { PhaseNode } from "./nodes/phase-node";
import { GateNode } from "./nodes/gate-node";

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

interface GateData {
  id?: string;
  name: string;
  status: string;
  fromPhase?: string;
  toPhase?: string;
  evalResult?: unknown;
}

interface Props {
  currentPhase: string;
  workflowStatus?: string;
  gates?: GateData[];
  onGateClick?: (gate: GateData) => void;
}

const PHASES = ["brainstorming", "ui_design", "planning", "detailed_design", "implementing", "security_audit", "finishing", "delivery", "operations", "iteration"];

export function WorkflowCanvas({ currentPhase, workflowStatus, gates = [], onGateClick }: Props) {
  const nodeTypes = useMemo(() => ({ phase: PhaseNode, gate: GateNode }), []);
  const currentIdx = PHASES.indexOf(currentPhase);

  const nodes: Node[] = useMemo(() => {
    const result: Node[] = [];
    let y = 60;
    PHASES.forEach((phase, i) => {
      let phaseStatus: string;
      if (i < currentIdx) phaseStatus = "completed";
      else if (i === currentIdx) phaseStatus = workflowStatus === "paused" ? "paused" : "active";
      else phaseStatus = "pending";

      result.push({
        id: `phase-${phase}`, type: "phase", position: { x: 220, y },
        data: {
          label: PHASE_LABELS[phase] || phase,
          phase,
          status: phaseStatus,
        },
      });
      y += 100;
      if (i < PHASES.length - 1) {
        const matchingGate = gates.find(g => g.fromPhase === phase);
        const gateStatus = matchingGate?.status === "waiting_human"
          ? "waiting_human"
          : i < currentIdx ? "passed" : "pending";
        result.push({
          id: `gate-${phase}`, type: "gate", position: { x: 235, y },
          data: {
            label: `${PHASE_LABELS[phase]} → ${PHASE_LABELS[PHASES[i + 1]]}`,
            status: gateStatus,
            gateId: matchingGate?.id,
            onGateClick: gateStatus === "waiting_human" && matchingGate && onGateClick
              ? () => onGateClick(matchingGate)
              : undefined,
          },
        });
        y += 70;
      }
    });
    return result;
  }, [currentIdx, workflowStatus, gates, onGateClick]);

  const edges: Edge[] = useMemo(() => {
    const result: Edge[] = [];
    PHASES.forEach((phase, i) => {
      if (i < PHASES.length - 1) {
        const passed = i < currentIdx;
        result.push(
          {
            id: `e-${phase}-gate`, source: `phase-${phase}`, target: `gate-${phase}`,
            type: "smoothstep",
            style: { stroke: passed ? 'var(--success)' : 'var(--surface-4)', strokeWidth: 2 },
            animated: i === currentIdx,
          },
          {
            id: `e-gate-${PHASES[i + 1]}`, source: `gate-${phase}`, target: `phase-${PHASES[i + 1]}`,
            type: "smoothstep",
            style: { stroke: passed ? 'var(--success)' : 'var(--surface-4)', strokeWidth: 2 },
            animated: i === currentIdx,
          },
        );
      }
    });
    return result;
  }, [currentIdx]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      fitView
      proOptions={{ hideAttribution: true }}
      style={{ background: 'var(--surface-1)' }}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--surface-3)" />
      <Controls
        className="!border-0 !shadow-none"
        style={{ background: 'var(--surface-2)', borderRadius: 'var(--radius-sm)' }}
      />
    </ReactFlow>
  );
}
