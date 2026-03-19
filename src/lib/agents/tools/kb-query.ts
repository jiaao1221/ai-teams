import { AgentTool } from "./index";
import { KnowledgeBaseRepository } from "@/lib/db/repositories/knowledge-base";

export class KBQueryTool implements AgentTool {
  name = "kb_query";
  definition = {
    name: "kb_query",
    description: "Search the shared knowledge base for design docs, API contracts, code conventions, ADRs, and project memory",
    parameters: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "Project ID to search within" },
        query: { type: "string", description: "Search keyword (searches title and content)" },
        category: {
          type: "string",
          description: "Filter by category",
          enum: ["design_doc", "api_contract", "code_convention", "adr", "project_memory"],
        },
      },
      required: ["project_id"],
    },
  };

  constructor(private repo: KnowledgeBaseRepository) {}

  async execute(args: Record<string, unknown>, _workDir: string): Promise<string> {
    const projectId = args.project_id as string;
    const query = args.query as string | undefined;
    const category = args.category as string | undefined;

    let results;
    if (query) {
      results = this.repo.search(projectId, query);
    } else if (category) {
      results = this.repo.findByCategory(projectId, category);
    } else {
      results = this.repo.findByProject(projectId);
    }

    return JSON.stringify({
      results: results.map(r => ({
        id: r.id,
        category: r.category,
        title: r.title,
        content: r.content,
        tags: r.tags,
        version: r.version,
      })),
    });
  }
}
