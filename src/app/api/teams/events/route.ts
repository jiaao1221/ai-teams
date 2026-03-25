import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// SSE事件流 - 模拟实时更新
export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      // 发送初始连接成功消息
      controller.enqueue(
        encoder.encode('event: connected\ndata: {"message": "SSE connected"}\n\n')
      );

      // 定期发送心跳
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(
            encoder.encode('event: heartbeat\ndata: {"time": ' + Date.now() + '}\n\n')
          );
        } catch {
          clearInterval(heartbeat);
        }
      }, 30000);

      // 60秒后关闭连接（生产环境应该持续保持）
      setTimeout(() => {
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // ignore
        }
      }, 60000);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
