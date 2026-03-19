import { execSync } from "child_process";
import { AgentTool } from "./index";

export class PackageManagerTool implements AgentTool {
  name = "package_manager";
  definition = {
    name: "package_manager",
    description: "Manage project dependencies",
    parameters: {
      type: "object",
      properties: {
        manager: { type: "string", enum: ["npm", "pip", "go"] },
        command: { type: "string" },
      },
      required: ["manager", "command"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const manager = args.manager as string;
    const command = args.command as string;
    if (/publish|login|token/i.test(command)) return JSON.stringify({ error: "Command blocked" });
    try {
      const cmd = manager === "go" ? `go ${command}` : `${manager} ${command}`;
      return JSON.stringify({ output: execSync(cmd, { cwd: workDir, encoding: "utf-8", timeout: 60000 }) });
    } catch (err: any) {
      return JSON.stringify({ error: err.stderr || err.message });
    }
  }
}
