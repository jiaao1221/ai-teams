import { readFileSync, writeFileSync, existsSync } from "fs";
import path from "path";
import { AgentTool } from "./index";

export class DesignTokenTool implements AgentTool {
  name = "design_token";
  definition = {
    name: "design_token",
    description: "Manage design system tokens",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["get", "set", "list"] },
        category: { type: "string" },
        key: { type: "string" },
        value: { type: "string" },
      },
      required: ["action"],
    },
  };

  async execute(args: Record<string, unknown>, workDir: string): Promise<string> {
    const tokenFile = path.resolve(workDir, "design-tokens.json");
    let tokens: Record<string, Record<string, string>> = {};
    if (existsSync(tokenFile)) tokens = JSON.parse(readFileSync(tokenFile, "utf-8"));
    const action = args.action as string;
    const category = args.category as string;
    const key = args.key as string;
    if (action === "list") return JSON.stringify({ tokens });
    if (action === "get") return JSON.stringify({ value: tokens[category]?.[key] ?? null });
    if (action === "set") {
      if (!tokens[category]) tokens[category] = {};
      tokens[category][key] = args.value as string;
      writeFileSync(tokenFile, JSON.stringify(tokens, null, 2));
      return JSON.stringify({ success: true });
    }
    return JSON.stringify({ error: "Unknown action" });
  }
}
