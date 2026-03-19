import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { AgentTool } from "./index";

export class FileWriteTool implements AgentTool {
  name = "file_write";
  definition = {
    name: "file_write",
    description: "Write content to a file",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "File path relative to workspace" },
        content: { type: "string", description: "Content to write" },
      },
      required: ["path", "content"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const filePath = path.resolve(workDir, args.path as string);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, args.content as string, "utf-8");
    return `Written to ${args.path}`;
  }
}
