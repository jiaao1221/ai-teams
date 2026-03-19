import { readFile } from "fs/promises";
import path from "path";
import { AgentTool } from "./index";

export class FileReadTool implements AgentTool {
  name = "file_read";
  definition = {
    name: "file_read",
    description: "Read the contents of a file",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "File path relative to workspace" } },
      required: ["path"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const filePath = path.resolve(workDir, args.path as string);
    return readFile(filePath, "utf-8");
  }
}
