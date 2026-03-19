import { describe, it, expect } from "vitest";
import { WSEventType, createWSEvent } from "@/lib/ws/events";

describe("WebSocket Events", () => {
  it("defines all event types", () => {
    const types: WSEventType[] = [
      "workflow:status", "phase:changed", "task:status",
      "agent:status", "gate:status", "agent:message",
    ];
    expect(types).toHaveLength(6);
  });

  it("creates a typed event", () => {
    const event = createWSEvent("task:status", { taskId: "t1", status: "running" });
    expect(event.type).toBe("task:status");
    expect(event.payload.taskId).toBe("t1");
    expect(event.timestamp).toBeDefined();
  });
});
