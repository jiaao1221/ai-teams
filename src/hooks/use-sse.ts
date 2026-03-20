"use client";
import { useEffect, useRef, useState, useCallback } from "react";

interface SSEEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

interface UseSSEOptions {
  url: string | null;
  onEvent?: (event: SSEEvent) => void;
}

export function useSSE({ url, onEvent }: UseSSEOptions) {
  const [events, setEvents] = useState<SSEEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const retryCount = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const connect = useCallback(() => {
    if (!url) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const fetchSSE = async () => {
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok || !res.body) return;

        setConnected(true);
        retryCount.current = 0;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            try {
              const event = JSON.parse(line.slice(6)) as SSEEvent;
              setEvents((prev) => {
                if (prev.some((e) => e.id === event.id)) return prev;
                return [...prev, event];
              });
              onEventRef.current?.(event);
            } catch { /* skip malformed */ }
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
      } finally {
        setConnected(false);
      }

      // Reconnect with exponential backoff
      if (!controller.signal.aborted) {
        const delay = Math.min(1000 * 2 ** retryCount.current, 10000);
        retryCount.current++;
        setTimeout(() => {
          if (!controller.signal.aborted) fetchSSE();
        }, delay);
      }
    };

    fetchSSE();
  }, [url]);

  useEffect(() => {
    connect();
    return () => {
      abortRef.current?.abort();
    };
  }, [connect]);

  const reset = useCallback(() => {
    setEvents([]);
  }, []);

  return { events, connected, reset };
}
