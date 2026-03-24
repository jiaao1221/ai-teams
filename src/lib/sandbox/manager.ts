import Docker from "dockerode";
import { mkdir } from "fs/promises";
import path from "path";

export interface SandboxConfig {
  projectId: string;
  image: string;
  memoryLimit?: string;
  cpuLimit?: number;
  networkDisabled?: boolean;
  timeout?: number;
}

interface ContainerConfig {
  Image: string;
  Cmd: string[];
  HostConfig: {
    Memory: number;
    NanoCpus: number;
    NetworkMode: string;
    SecurityOpt: string[];
    Binds: string[];
  };
  WorkingDir: string;
  User: string;
}

function parseMemory(mem: string): number {
  const units: Record<string, number> = { k: 1024, m: 1024 ** 2, g: 1024 ** 3 };
  const match = mem.match(/^(\d+)([kmg])$/i);
  if (!match) return 512 * 1024 * 1024;
  return parseInt(match[1]) * (units[match[2].toLowerCase()] || 1);
}

export class SandboxManager {
  private docker: Docker;
  private containers = new Map<string, Docker.Container>();

  constructor(dockerHost?: string) {
    this.docker = dockerHost
      ? new Docker({ host: dockerHost, port: 2375 })
      : new Docker();
  }

  buildContainerConfig(config: SandboxConfig, hostProjectDir?: string): ContainerConfig {
    const binds: string[] = [];
    if (hostProjectDir) {
      binds.push(`${hostProjectDir}:/home/sandbox/workspace`);
    }

    return {
      Image: config.image,
      Cmd: ["sleep", "infinity"],
      HostConfig: {
        Memory: parseMemory(config.memoryLimit || "512m"),
        NanoCpus: (config.cpuLimit || 1) * 1e9,
        NetworkMode: config.networkDisabled ? "none" : "bridge",
        SecurityOpt: ["no-new-privileges"],
        Binds: binds,
      },
      WorkingDir: "/home/sandbox/workspace",
      User: "sandbox",
    };
  }

  private getHostProjectDir(projectId: string): string {
    return path.join(process.cwd(), "data/sandboxes", projectId, "workspace");
  }

  async create(config: SandboxConfig): Promise<string> {
    // Create host directory for sandbox
    const hostProjectDir = this.getHostProjectDir(config.projectId);
    await mkdir(hostProjectDir, { recursive: true });

    const containerConfig = this.buildContainerConfig(config, hostProjectDir);
    const container = await this.docker.createContainer(containerConfig as Docker.ContainerCreateOptions);
    await container.start();
    this.containers.set(config.projectId, container);
    return container.id;
  }

  async exec(projectId: string, command: string[]): Promise<{ stdout: string; exitCode: number }> {
    const container = this.containers.get(projectId);
    if (!container) throw new Error(`No sandbox for project ${projectId}`);
    const exec = await container.exec({
      Cmd: command,
      AttachStdout: true,
      AttachStderr: true,
      WorkingDir: "/home/sandbox/workspace",
    });
    const stream = await exec.start({ Detach: false, Tty: false });
    const output = await new Promise<string>((resolve) => {
      let data = "";
      stream.on("data", (chunk: Buffer) => { data += chunk.toString(); });
      stream.on("end", () => resolve(data));
    });
    const inspect = await exec.inspect();
    return { stdout: output, exitCode: inspect.ExitCode || 0 };
  }

  async destroy(projectId: string): Promise<void> {
    const container = this.containers.get(projectId);
    if (!container) return;
    try { await container.stop({ t: 5 }); } catch {}
    await container.remove({ force: true });
    this.containers.delete(projectId);
  }

  async destroyAll(): Promise<void> {
    for (const projectId of this.containers.keys()) {
      await this.destroy(projectId);
    }
  }

  getWorkspacePath(projectId: string): string {
    return this.getHostProjectDir(projectId);
  }
}
