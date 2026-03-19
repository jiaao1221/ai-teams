import { Server as HTTPServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { WSEvent } from "./events";

let io: SocketIOServer | null = null;

export function initWebSocket(httpServer: HTTPServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: { origin: "*", methods: ["GET", "POST"] },
    path: "/api/ws",
  });
  io.on("connection", (socket) => {
    socket.on("join:project", (projectId: string) => { socket.join(`project:${projectId}`); });
    socket.on("leave:project", (projectId: string) => { socket.leave(`project:${projectId}`); });
  });
  return io;
}

export function broadcast(projectId: string, event: WSEvent) {
  if (io) io.to(`project:${projectId}`).emit(event.type, event);
}

export function getIO(): SocketIOServer | null { return io; }
