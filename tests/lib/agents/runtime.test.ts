import { describe, it, expect } from "vitest";
import { AgentIPCMessage, AgentStatus } from "@/lib/agents/types";

describe("Agent IPC Types", () => {
  it("defines valid message types", () => {
    const msg: AgentIPCMessage = {
      type: "task_assign",
      payload: { taskId: "t1", description: "do something" },
    };
    expect(msg.type).toBe("task_assign");
  });

  it("defines valid status values", () => {
    const statuses: AgentStatus[] = ["idle", "running", "waiting", "error"];
    expect(statuses).toHaveLength(4);
  });
});
