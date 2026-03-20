"use client";
import { useEffect, useState } from "react";

interface EvalResult {
  summary?: string;
  scores?: Record<string, number>;
  structureErrors?: string[];
  testOutput?: string;
}

interface GateInfo {
  id: string;
  name: string;
  status: string;
  fromPhase: string;
  toPhase: string;
  evalResult?: EvalResult | null;
}

interface Props {
  gate: GateInfo | null;
  open: boolean;
  onApprove: (gateId: string) => void;
  onReject: (gateId: string, feedback: string) => void;
  busy: boolean;
}

export function GateApprovalModal({ gate, open, onApprove, onReject, busy }: Props) {
  const [feedback, setFeedback] = useState("");
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    if (open && gate) {
      setFeedback("");
      setShowDetails(false);
    }
  }, [open, gate?.id]);

  if (!open || !gate) return null;

  const evalResult = gate.evalResult;

  const handleReject = () => {
    if (!feedback.trim()) return;
    onReject(gate.id, feedback.trim());
    setFeedback("");
  };

  const handleApprove = () => {
    onApprove(gate.id);
    setFeedback("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.6)" }}
    >
      <div
        className="w-full max-w-lg rounded-lg shadow-xl mx-4"
        style={{ background: "var(--surface-0)", border: "1px solid var(--border)" }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center gap-2">
            <span className="text-sm">🚧</span>
            <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              门禁审批
            </h3>
          </div>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            {gate.name}
          </p>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3 max-h-[60vh] overflow-y-auto">
          {/* Summary */}
          {evalResult?.summary && (
            <div>
              <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                评估摘要
              </div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-primary)" }}>
                {evalResult.summary}
              </p>
            </div>
          )}

          {/* Expandable details */}
          {(evalResult?.scores || evalResult?.structureErrors || evalResult?.testOutput) && (
            <div>
              <button
                onClick={() => setShowDetails(!showDetails)}
                className="text-[11px] font-medium"
                style={{ color: "var(--accent)" }}
              >
                {showDetails ? "▼ 隐藏详情" : "▶ 查看详情"}
              </button>

              {showDetails && (
                <div className="mt-2 space-y-2">
                  {evalResult?.scores && (
                    <div>
                      <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                        评分
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {Object.entries(evalResult.scores).map(([key, val]) => (
                          <div
                            key={key}
                            className="flex justify-between text-[11px] px-2 py-1 rounded"
                            style={{ background: "var(--surface-2)" }}
                          >
                            <span style={{ color: "var(--text-secondary)" }}>{key}</span>
                            <span
                              style={{
                                color: val >= 0.8 ? "var(--success)" : val >= 0.5 ? "var(--warning)" : "var(--error, #ef4444)",
                                fontWeight: 600,
                              }}
                            >
                              {typeof val === "number" ? (val * 100).toFixed(0) + "%" : String(val)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {evalResult?.structureErrors && evalResult.structureErrors.length > 0 && (
                    <div>
                      <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                        结构错误
                      </div>
                      <ul className="space-y-0.5">
                        {evalResult.structureErrors.map((err, i) => (
                          <li key={i} className="text-[11px] px-2" style={{ color: "var(--error, #ef4444)" }}>
                            • {err}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {evalResult?.testOutput && (
                    <div>
                      <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                        测试输出
                      </div>
                      <pre
                        className="text-[10px] p-2 rounded overflow-x-auto whitespace-pre-wrap"
                        style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}
                      >
                        {evalResult.testOutput}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Reject feedback */}
          <div>
            <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
              拒绝反馈（可选）
            </div>
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="输入拒绝原因..."
              rows={3}
              className="w-full text-xs rounded px-3 py-2 outline-none resize-none"
              style={{
                background: "var(--surface-2)",
                color: "var(--text-primary)",
                border: "1px solid var(--border)",
              }}
            />
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex justify-end gap-2 px-5 py-3 border-t"
          style={{ borderColor: "var(--border)" }}
        >
          <button
            onClick={handleReject}
            disabled={busy || !feedback.trim()}
            className="text-xs px-4 py-1.5 rounded font-medium transition-opacity"
            style={{
              background: "var(--error, #ef4444)",
              color: "#fff",
              opacity: busy || !feedback.trim() ? 0.5 : 1,
              cursor: busy || !feedback.trim() ? "not-allowed" : "pointer",
            }}
          >
            拒绝
          </button>
          <button
            onClick={handleApprove}
            disabled={busy}
            className="text-xs px-4 py-1.5 rounded font-medium transition-opacity"
            style={{
              background: "var(--success)",
              color: "#fff",
              opacity: busy ? 0.5 : 1,
              cursor: busy ? "not-allowed" : "pointer",
            }}
          >
            {busy ? "处理中..." : "批准"}
          </button>
        </div>
      </div>
    </div>
  );
}
