import { AgentTool } from "./index";

const DEFAULT_MAX_RESULTS = 10;

export class WebSearchTool implements AgentTool {
  name = "web_search";
  definition = {
    name: "web_search",
    description: "Search the web for information. Returns titles, URLs, and snippets.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
        max_results: { type: "number", description: "Maximum number of results (default 10)" },
      },
      required: ["query"],
    },
  };

  async execute(args: Record<string, unknown>, _workDir: string): Promise<string> {
    const query = args.query as string;
    const maxResults = (args.max_results as number) || DEFAULT_MAX_RESULTS;
    const endpoint = process.env.WEB_SEARCH_API_URL || "https://api.search.example.com/search";
    const apiKey = process.env.WEB_SEARCH_API_KEY || "";
    try {
      const response = await fetch(`${endpoint}?q=${encodeURIComponent(query)}&count=${maxResults}`, {
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return JSON.stringify({ error: `Search API returned ${response.status}` });
      const data = await response.json();
      const results = (data.results || []).slice(0, maxResults).map((r: any) => ({ title: r.title, url: r.url, snippet: r.snippet }));
      return JSON.stringify({ results });
    } catch (err: any) { return JSON.stringify({ error: err.message }); }
  }
}
