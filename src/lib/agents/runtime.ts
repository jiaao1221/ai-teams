import { ChildProcess } from "child_process";
import path from "path";
import { EventEmitter } from "events";
import { AgentIPCMessage, AgentConfig } from "./types";
import { MessageRouter } from "./message-router";

interface ManagedAgent {
  config: AgentConfig;
  process: ChildProcess | null;
  status: "idle" | "running" | "waiting" | "error";
}

export class AgentRuntime extends EventEmitter {
  private agents = new Map<string, ManagedAgent>();
  private messageRouter = new MessageRouter();

  getMessageRouter(): MessageRouter { return this.messageRouter; }

  spawn(config: AgentConfig): string {
    // Try multiple paths to find spawner.js — handles both dev and standalone modes
    const candidates = [
      path.join(process.cwd(), "src/lib/agents/spawner.js"),
      path.resolve(process.cwd(), "../src/lib/agents/spawner.js"),
      path.resolve(process.cwd(), "../../src/lib/agents/spawner.js"),
    ];
    let spawnerPath = candidates[0];
    for (const c of candidates) {
      try { require("fs").accessSync(c); spawnerPath = c; break; } catch {}
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { spawnWorker } = require(/* turbopackIgnore: true */ spawnerPath) as { spawnWorker: (p: string | undefined, env: NodeJS.ProcessEnv) => ChildProcess };
    const child = spawnWorker(process.env.AGENT_WORKER_PATH, { ...process.env, AGENT_CONFIG: JSON.stringify(config) });

    const managed: ManagedAgent = { config, process: child, status: "idle" };

    child.on("message", (msg: AgentIPCMessage) => {
      this.emit("message", config.id, msg);
      if (msg.type === "status_update") {
        managed.status = (msg.payload.status as ManagedAgent["status"]) || "idle";
        this.emit("status", config.id, managed.status);
      }
    });

    child.stderr?.on("data", (data: Buffer) => {
      console.error(`[Agent ${config.id} stderr]`, data.toString());
    });

    child.stdout?.on("data", (data: Buffer) => {
      console.log(`[Agent ${config.id} stdout]`, data.toString());
    });

    child.on("error", (err) => {
      console.error(`[Agent ${config.id} error]`, err.message);
      managed.status = "error";
      this.emit("error", config.id, err);
    });

    child.on("exit", (code) => {
      console.log(`[Agent ${config.id}] exited with code ${code}`);
      managed.status = "error";
      managed.process = null;
      this.emit("exit", config.id, code);
    });

    this.agents.set(config.id, managed);
    return config.id;
  }

  send(agentId: string, message: AgentIPCMessage): boolean {
    const agent = this.agents.get(agentId);
    if (!agent?.process?.connected) return false;
    agent.process.send(message);
    return true;
  }

  kill(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    if (!agent?.process) return false;
    agent.process.kill();
    agent.process = null;
    agent.status = "idle";
    return true;
  }

  getStatus(agentId: string): string | undefined {
    return this.agents.get(agentId)?.status;
  }

  getAll(): Array<{ id: string; status: string }> {
    return Array.from(this.agents.entries()).map(([id, a]) => ({ id, status: a.status }));
  }
}
