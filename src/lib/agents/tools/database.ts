import { execSync } from "child_process";
import { AgentTool } from "./index";

export class DatabaseTool implements AgentTool {
  name = "database";
  definition = {
    name: "database",
    description: "Execute SQL queries and manage migrations",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["query", "migrate", "schema"] },
        sql: { type: "string" },
        migration_command: { type: "string" },
      },
      required: ["action"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const action = args.action as string;
    try {
      if (action === "query") {
        const sql = args.sql as string;
        if (/drop|truncate/i.test(sql) && !/where/i.test(sql))
          return JSON.stringify({ error: "Destructive query blocked" });
        const result = execSync(
          `sqlite3 -json "${process.env.DATABASE_URL || "./data/ai-teams.db"}" "${sql.replace(/"/g, '\\"')}"`,
          { cwd: workDir, encoding: "utf-8", timeout: 10000 }
        );
        return JSON.stringify({ rows: JSON.parse(result || "[]") });
      }
      if (action === "schema") {
        const result = execSync(
          `sqlite3 "${process.env.DATABASE_URL || "./data/ai-teams.db"}" ".schema"`,
          { cwd: workDir, encoding: "utf-8", timeout: 10000 }
        );
        return JSON.stringify({ schema: result });
      }
      return JSON.stringify({ error: "Unknown action" });
    } catch (err: any) {
      return JSON.stringify({ error: err.message });
    }
  }
}
