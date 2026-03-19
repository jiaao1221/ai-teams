import { writeFileSync } from "fs";
import path from "path";
import { AgentTool } from "./index";

const DIAGRAM_TEMPLATES: Record<string, string> = {
  c4_context: 'graph TB',
  c4_container: 'graph TB',
  flowchart: 'flowchart TD',
  er_diagram: 'erDiagram',
  sequence: 'sequenceDiagram',
  network_topology: 'graph LR',
};

export class DiagramTool implements AgentTool {
  name = "diagram";
  definition = {
    name: "diagram",
    description: "Generate architecture diagrams in Mermaid format",
    parameters: {
      type: "object",
      properties: {
        type: { type: "string", description: "Diagram type", enum: Object.keys(DIAGRAM_TEMPLATES) },
        content: { type: "string", description: "Diagram description" },
        output_path: { type: "string", description: "Output file path" },
      },
      required: ["type", "content"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const type = args.type as string;
    const content = args.content as string;
    const outputPath = args.output_path as string | undefined;
    const prefix = DIAGRAM_TEMPLATES[type] || 'graph TB';
    const mermaid = '```mermaid\n' + prefix + '\n  ' + content.replace(/\n/g, '\n  ') + '\n```';
    if (outputPath) writeFileSync(path.resolve(workDir, outputPath), mermaid, 'utf-8');
    return JSON.stringify({ type, format: 'mermaid', content: mermaid });
  }
}
