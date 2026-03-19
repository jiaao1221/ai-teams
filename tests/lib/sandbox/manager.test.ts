import { describe, it, expect } from "vitest";
import { SandboxManager, SandboxConfig } from "@/lib/sandbox/manager";

describe("SandboxManager", () => {
  it("creates a manager instance", () => {
    const manager = new SandboxManager();
    expect(manager).toBeDefined();
  });

  it("generates container config from sandbox config", () => {
    const manager = new SandboxManager();
    const config: SandboxConfig = {
      projectId: "p1",
      image: "ai-teams-sandbox:latest",
      memoryLimit: "512m",
      cpuLimit: 1,
      networkDisabled: true,
      timeout: 300000,
    };
    const containerConfig = manager.buildContainerConfig(config);
    expect(containerConfig.Image).toBe("ai-teams-sandbox:latest");
    expect(containerConfig.HostConfig.Memory).toBe(536870912);
    expect(containerConfig.HostConfig.NetworkMode).toBe("none");
  });
});
