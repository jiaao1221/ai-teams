import { PhaseGraph } from "./phase-graph";

export function buildDefaultGraph(): PhaseGraph {
  const graph = new PhaseGraph();
  graph.addSequence([
    "brainstorming",
    "ui_design",
    "planning",
    "detailed_design",
    "implementing",
    "security_audit",
    "finishing",
  ]);
  graph.addConditionalEdge("security_audit", "implementing", "security_failed");
  return graph;
}
