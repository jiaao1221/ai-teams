import { AgentIPCMessage, AgentConfig } from "./types";

const config: AgentConfig = JSON.parse(process.env.AGENT_CONFIG || "{}");

function sendMessage(msg: AgentIPCMessage) {
  if (process.send) {
    process.send({ ...msg, timestamp: new Date().toISOString() });
  }
}

process.on("message", async (msg: AgentIPCMessage) => {
  switch (msg.type) {
    case "task_assign":
      sendMessage({ type: "status_update", payload: { status: "running" } });
      sendMessage({ type: "task_complete", payload: { taskId: msg.payload.taskId, result: "placeholder" } });
      sendMessage({ type: "status_update", payload: { status: "idle" } });
      break;
    case "shutdown":
      sendMessage({ type: "status_update", payload: { status: "idle" } });
      process.exit(0);
      break;
  }
});

sendMessage({ type: "status_update", payload: { status: "idle" } });
