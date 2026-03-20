import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { EventRepository } from "@/lib/db/repositories/event";
import { WorkflowRepository } from "@/lib/db/repositories/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const wfRepo = new WorkflowRepository(db);
  const wf = wfRepo.findById(id);
  if (!wf) {
    return new Response("Workflow not found", { status: 404 });
  }

  const eventRepo = new EventRepository(db);
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      const existing = eventRepo.findByWorkflow(id);
      for (const evt of existing) {
        if (closed) return;
        const data = JSON.stringify({
          id: evt.id,
          type: evt.type,
          payload: evt.payload,
          timestamp: evt.timestamp,
        });
        controller.enqueue(encoder.encode(`data: ${data}\n\n`));
      }

      let lastId = existing.length > 0 ? existing[existing.length - 1].id : "";

      const interval = setInterval(() => {
        if (closed) {
          clearInterval(interval);
          return;
        }

        try {
          const newEvents = lastId
            ? eventRepo.findByWorkflowAfter(id, lastId)
            : eventRepo.findByWorkflow(id);

          for (const evt of newEvents) {
            const data = JSON.stringify({
              id: evt.id,
              type: evt.type,
              payload: evt.payload,
              timestamp: evt.timestamp,
            });
            controller.enqueue(encoder.encode(`data: ${data}\n\n`));
            lastId = evt.id;
          }

          const currentWf = wfRepo.findById(id);
          if (currentWf && (currentWf.status === "completed" || currentWf.status === "failed")) {
            const finalEvents = lastId
              ? eventRepo.findByWorkflowAfter(id, lastId)
              : [];
            for (const evt of finalEvents) {
              const data = JSON.stringify({
                id: evt.id,
                type: evt.type,
                payload: evt.payload,
                timestamp: evt.timestamp,
              });
              controller.enqueue(encoder.encode(`data: ${data}\n\n`));
            }
            clearInterval(interval);
            controller.close();
          }
        } catch {
          clearInterval(interval);
          if (!closed) controller.close();
        }
      }, 500);

      _req.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(interval);
        try { controller.close(); } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
