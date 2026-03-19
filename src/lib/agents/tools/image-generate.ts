import { AgentTool } from "./index";

export class ImageGenerateTool implements AgentTool {
  name = "image_generate";
  definition = {
    name: "image_generate",
    description: "Generate wireframes and UI prototypes from text descriptions",
    parameters: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Description of wireframe/prototype" },
        style: { type: "string", enum: ["wireframe", "mockup", "prototype"] },
      },
      required: ["prompt"],
    },
  };

  async execute(args: Record<string, unknown>): Promise<string> {
    const prompt = args.prompt as string;
    const style = (args.style as string) || "wireframe";
    const endpoint = process.env.IMAGE_GENERATE_API_URL;
    if (!endpoint) return JSON.stringify({ placeholder: true, prompt, style });
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, style }),
        signal: AbortSignal.timeout(60000),
      });
      const data = await res.json();
      return JSON.stringify({ url: data.url, prompt, style });
    } catch (err: any) {
      return JSON.stringify({ error: err.message });
    }
  }
}
