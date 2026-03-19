import { AgentTool } from "./index";

export class BrowserTool implements AgentTool {
  name = "browser";
  definition = {
    name: "browser",
    description: "Browser automation: screenshots, DOM inspection, navigation",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["screenshot", "dom_inspect", "navigate"] },
        url: { type: "string" },
        selector: { type: "string" },
        output_path: { type: "string" },
      },
      required: ["action", "url"],
    },
  };

  async execute(args: Record<string, unknown>): Promise<string> {
    return JSON.stringify({
      action: args.action,
      url: args.url,
      status: "placeholder",
      message: "Browser tool requires Playwright runtime",
    });
  }
}
