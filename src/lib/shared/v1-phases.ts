export type V1Phase = "brainstorming" | "ui_design" | "planning" | "implementing" | "finishing";

export interface V1PhaseConfig {
  id: V1Phase;
  label: string;
  icon: string;
  color: string;
  artifactType: "spec" | "plan" | "code" | "report" | "ui_design";
  roleTemplate: string;
  taskDescription: string;
  maxIterations: number;
}

export const V1_PHASES: V1PhaseConfig[] = [
  {
    id: "brainstorming",
    label: "头脑风暴",
    icon: "💡",
    color: "#fbbf24",
    artifactType: "spec",
    roleTemplate: "product_manager",
    taskDescription:
      "Based on the project description, generate a requirements specification. Include:\n" +
      "1. A '需求' (Requirements) section listing functional and non-functional requirements\n" +
      "2. A '约束' (Constraints) section listing technical and business constraints\n" +
      "3. A '成功标准' (Success Criteria) section with measurable, testable criteria\n\n" +
      "Use markdown headers for each section. Be specific and actionable.",
    maxIterations: 15,
  },
  {
    id: "ui_design",
    label: "UI 设计",
    icon: "🎨",
    color: "#a78bfa",
    artifactType: "ui_design",
    roleTemplate: "ui_designer",
    taskDescription:
      "Based on the requirements specification, generate a high-fidelity UI prototype as a complete, self-contained HTML file with inline CSS.\n" +
      "Include responsive layout, component hierarchy, color scheme, typography, and interactive states.\n" +
      "Cover all key screens described in the requirements. The output MUST be a valid HTML document.",
    maxIterations: 15,
  },
  {
    id: "planning",
    label: "规划",
    icon: "📋",
    color: "#60a5fa",
    artifactType: "plan",
    roleTemplate: "architect",
    taskDescription:
      "Based on the requirements specification, create an implementation plan. Include:\n" +
      "1. File paths and module structure\n" +
      "2. Task breakdown with clear deliverables\n" +
      "3. Technology selection with rationale\n" +
      "4. Test strategy\n\n" +
      "Use markdown headers. Each task should be small enough to implement in one pass.",
    maxIterations: 15,
  },
  {
    id: "implementing",
    label: "实现",
    icon: "⚙️",
    color: "#22d3bb",
    artifactType: "code",
    roleTemplate: "engineer",
    taskDescription:
      "Based on the implementation plan, write the code. You MUST use tools to create files — do NOT just describe code.\n\n" +
      "For each file in the plan:\n" +
      "1. Use file_write to create the file with complete, working code\n" +
      "2. Use shell to run any necessary setup commands (npm install, etc.)\n" +
      "3. Use shell to run tests if a test strategy was defined\n\n" +
      "Create ALL files mentioned in the plan. Every file must be complete and runnable.",
    maxIterations: 25,
  },
  {
    id: "finishing",
    label: "收尾",
    icon: "✅",
    color: "#34d399",
    artifactType: "report",
    roleTemplate: "engineer",
    taskDescription:
      "Review and finalize the project:\n" +
      "1. Run all tests and fix any failures\n" +
      "2. Verify all planned files exist\n" +
      "3. Generate a final report summarizing what was built, test results, and any known issues\n\n" +
      "Use shell to run tests. Use file_read to verify files. Output a comprehensive report.",
    maxIterations: 20,
  },
];

export const V1_PHASE_ORDER: V1Phase[] = V1_PHASES.map((p) => p.id);

export const V1_GATE_CONFIGS = [
  { from: "brainstorming" as V1Phase, to: "ui_design" as V1Phase, label: "头脑风暴 → UI 设计" },
  { from: "ui_design" as V1Phase, to: "planning" as V1Phase, label: "UI 设计 → 规划" },
  { from: "planning" as V1Phase, to: "implementing" as V1Phase, label: "规划 → 实现" },
  { from: "implementing" as V1Phase, to: "finishing" as V1Phase, label: "实现 → 收尾" },
];

export function getPhaseConfig(phase: V1Phase): V1PhaseConfig {
  const config = V1_PHASES.find((p) => p.id === phase);
  if (!config) throw new Error(`Unknown V1 phase: ${phase}`);
  return config;
}
