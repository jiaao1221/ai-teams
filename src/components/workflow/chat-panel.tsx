"use client";
import { useState, useRef, useEffect, FormEvent } from "react";

interface ChatMessage {
  role: string;
  content: string;
}

interface Props {
  messages: ChatMessage[];
  readyToGenerate: boolean;
  onSend: (message: string) => void;
  onGenerate: () => void;
  onManualReady?: () => void;
  sending: boolean;
}

export function ChatPanel({ messages, readyToGenerate, onSend, onGenerate, onManualReady, sending }: Props) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    onSend(trimmed);
    setInput("");
  };

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: "var(--border)", background: "var(--surface-0)" }}
      >
        <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
          需求对话
        </span>
        <button
          className="text-xs px-3 py-1.5 rounded font-medium transition-opacity"
          style={{
            background: readyToGenerate && !sending ? "var(--accent)" : "var(--surface-3)",
            color: readyToGenerate && !sending ? "#fff" : "var(--text-muted)",
            cursor: readyToGenerate && !sending ? "pointer" : "not-allowed",
            opacity: readyToGenerate && !sending ? 1 : 0.5,
          }}
          disabled={!readyToGenerate || sending}
          onClick={onGenerate}
        >
          {sending ? "生成中..." : "生成设计文档"}
        </button>
      </div>

      {/* Manual generate hint */}
      {!readyToGenerate && messages.length > 0 && (
        <div
          className="px-4 py-2 text-[10px] text-center"
          style={{ background: "var(--surface-1)", color: "var(--text-muted)" }}
        >
          <span>AI 认为信息还不够？如果你确认信息已足够，</span>
          <button
            onClick={onManualReady}
            disabled={sending}
            className="underline hover:no-underline ml-1"
            style={{ color: "var(--accent)" }}
          >
            点击强制生成设计文档
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-3"
        style={{ background: "var(--surface-1)" }}
      >
        {messages.length === 0 && (
          <p className="text-xs text-center py-8" style={{ color: "var(--text-muted)" }}>
            工作流已暂停，等待需求对话...
          </p>
        )}
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className="max-w-[80%] rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap"
              style={{
                background: msg.role === "user" ? "var(--accent)" : "var(--surface-2)",
                color: msg.role === "user" ? "#fff" : "var(--text-primary)",
              }}
            >
              {msg.content}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex justify-start">
            <div
              className="rounded-lg px-3 py-2 text-xs animate-pulse"
              style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}
            >
              思考中...
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex gap-2 border-t p-3"
        style={{ borderColor: "var(--border)", background: "var(--surface-0)" }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="描述你的需求..."
          disabled={sending}
          className="flex-1 text-xs rounded px-3 py-2 outline-none"
          style={{
            background: "var(--surface-2)",
            color: "var(--text-primary)",
            border: "1px solid var(--border)",
          }}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="text-xs px-3 py-2 rounded font-medium transition-opacity"
          style={{
            background: "var(--accent)",
            color: "#fff",
            opacity: sending || !input.trim() ? 0.5 : 1,
            cursor: sending || !input.trim() ? "not-allowed" : "pointer",
          }}
        >
          发送
        </button>
      </form>
    </div>
  );
}
