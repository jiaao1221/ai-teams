import { exec } from "child_process";
import { promisify } from "util";
import { AgentTool } from "./index";

const execAsync = promisify(exec);

export class ShellTool implements AgentTool {
  name = "shell";
  definition = {
    name: "shell",
    description: "Execute a shell command in the workspace",
    parameters: {
      type: "object",
      properties: { command: { type: "string", description: "Shell command to execute" } },
      required: ["command"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const { stdout, stderr } = await execAsync(args.command as string, {
      cwd: workDir,
      timeout: 30000,
    });
    return stdout + (stderr ? `\nSTDERR: ${stderr}` : "");
  }
}
