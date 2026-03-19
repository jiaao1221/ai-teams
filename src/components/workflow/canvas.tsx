"use client";
import { useMemo } from "react";
import { ReactFlow, Background, Controls, Node, Edge, BackgroundVariant } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { PhaseNode } from "./nodes/phase-node";
import { GateNode } from "./nodes/gate-node";

interface Props { currentPhase: string; }

const PHASES = ["brainstorming", "planning", "implementing", "finishing"];

export function WorkflowCanvas({ currentPhase }: Props) {
  const nodeTypes = useMemo(() => ({ phase: PhaseNode, gate: GateNode }), []);
  const currentIdx = PHASES.indexOf(currentPhase);

  const nodes: Node[] = useMemo(() => {
    const result: Node[] = [];
    let y = 50;
    PHASES.forEach((phase, i) => {
      result.push({
        id: `phase-${phase}`, type: "phase", position: { x: 200, y },
        data: {
          label: phase.charAt(0).toUpperCase() + phase.slice(1), phase,
          status: i < currentIdx ? "completed" : i === currentIdx ? "active" : "pending",
        },
      });
      y += 80;
      if (i < PHASES.length - 1) {
        result.push({
          id: `gate-${phase}`, type: "gate", position: { x: 210, y },
          data: { label: `${phase} → ${PHASES[i + 1]}`, status: i < currentIdx ? "passed" : "pending" },
        });
        y += 60;
      }
    });
    return result;
  }, [currentIdx]);

  const edges: Edge[] = useMemo(() => {
    const result: Edge[] = [];
    PHASES.forEach((phase, i) => {
      if (i < PHASES.length - 1) {
        result.push(
          { id: `e-${phase}-gate`, source: `phase-${phase}`, target: `gate-${phase}`, type: "smoothstep" },
          { id: `e-gate-${PHASES[i + 1]}`, source: `gate-${phase}`, target: `phase-${PHASES[i + 1]}`, type: "smoothstep" },
        );
      }
    });
    return result;
  }, []);

  return (
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes as any} fitView className="bg-slate-900">
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#1e293b" />
      <Controls className="!bg-slate-800 !border-slate-700" />
    </ReactFlow>
  );
}
