import { AgentTool } from "./index";

const BLOCKED_HOSTS = ['localhost', '127.0.0.1', '0.0.0.0', '::1', '169.254.169.254'];

export class HttpClientTool implements AgentTool {
  name = "http_client";
  definition = {
    name: "http_client",
    description: "Make HTTP requests to external APIs. Supports GET, POST, PUT, PATCH, DELETE.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full URL to request" },
        method: { type: "string", description: "HTTP method", enum: ["GET", "POST", "PUT", "PATCH", "DELETE"] },
        headers: { type: "string", description: "JSON string of headers" },
        body: { type: "string", description: "Request body (for POST/PUT/PATCH)" },
      },
      required: ["url", "method"],
    },
  };

  async execute(args: Record<string, unknown>, _workDir: string): Promise<string> {
    const url = args.url as string;
    const method = (args.method as string) || "GET";
    try {
      const parsed = new URL(url);
      if (BLOCKED_HOSTS.includes(parsed.hostname)) {
        return JSON.stringify({ error: "Request blocked — internal/localhost URLs are not allowed" });
      }
    } catch {
      return JSON.stringify({ error: "Invalid URL" });
    }
    const headers = args.headers ? JSON.parse(args.headers as string) : {};
    const body = args.body as string | undefined;
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: ["POST", "PUT", "PATCH"].includes(method) ? body : undefined,
        signal: AbortSignal.timeout(30000),
      });
      const text = await response.text();
      return JSON.stringify({
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: text,
      });
    } catch (err: unknown) {
      return JSON.stringify({ error: (err as Error).message });
    }
  }
}
