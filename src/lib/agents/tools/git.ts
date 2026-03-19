import { execSync } from "child_process";
import { AgentTool } from "./index";

const BLOCKED_PATTERNS = [/push\s+--force/, /push\s+-f/, /reset\s+--hard/, /clean\s+-fd/];
const ALLOWED_SUBCOMMANDS = /^(status|log|diff|branch|checkout|add|commit|merge|stash|show|tag|remote|fetch|pull|push|rebase|cherry-pick)/;

export class GitTool implements AgentTool {
  name = "git";
  definition = {
    name: "git",
    description: "Execute git commands for version control operations",
    parameters: {
      type: "object",
      properties: { command: { type: "string", description: "Git subcommand and arguments" } },
      required: ["command"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const command = (args.command as string).trim();
    if (!ALLOWED_SUBCOMMANDS.test(command)) return "Error: command blocked — only git subcommands are allowed";
    for (const p of BLOCKED_PATTERNS) { if (p.test(command)) return "Error: command blocked — destructive git operations are not allowed"; }
    try {
      return execSync(`git ${command}`, { cwd: workDir, encoding: "utf-8", timeout: 30000, stdio: ["pipe", "pipe", "pipe"] }) || "(no output)";
    } catch (err: any) { return `Error: ${err.stderr || err.message}`; }
  }
}
