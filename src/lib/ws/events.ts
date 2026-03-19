export type WSEventType =
  | "workflow:status" | "phase:changed" | "task:status"
  | "agent:status" | "gate:status" | "agent:message";

export interface WSEvent {
  type: WSEventType;
  payload: Record<string, unknown>;
  timestamp: string;
}

export function createWSEvent(type: WSEventType, payload: Record<string, unknown>): WSEvent {
  return { type, payload, timestamp: new Date().toISOString() };
}
