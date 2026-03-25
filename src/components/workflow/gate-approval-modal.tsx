"use client";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";

interface GateJudgeScore {
  dimension: string;
  score: number;
  reason: string;
}

interface EvalResult {
  passed: boolean;
  scores: GateJudgeScore[];
  average: number;
  structureErrors: string[];
  structureTotal?: number;
  threshold?: number;
  testResult?: { passed: boolean; output: string };
  allApplicableFailed: boolean;
  feedback: string;
}

interface GateInfo {
  id: string;
  name: string;
  status: string;
  fromPhase: string;
  toPhase: string;
  evalResult?: EvalResult | null;
}

interface ArtifactContent {
  content: string;
  type: string;
  name: string;
}

type ModalTab = "artifact" | "eval";

interface Props {
  gate: GateInfo | null;
  open: boolean;
  onApprove: (gateId: string) => Promise<void> | void;
  onReject: (gateId: string, feedback: string) => Promise<void> | void;
  onClose: () => void;
  busy: boolean;
  artifact?: ArtifactContent | null;
}

function ArtifactPreview({ content, type }: { content: string; type: string }) {
  if (type === "ui_design") {
    return (
      <iframe
        srcDoc={content}
        sandbox="allow-scripts allow-same-origin"
        className="w-full border-0 rounded"
        style={{ background: "#fff", minHeight: 600, height: "70vh" }}
        title="UI Design Preview"
      />
    );
  }
  if (type === "code") {
    return (
      <pre
        className="text-xs p-3 rounded overflow-auto whitespace-pre-wrap"
        style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}
      >
        <code>{content}</code>
      </pre>
    );
  }
  // spec, plan, report — render as markdown
  return (
    <div
      className="prose-sm p-4 rounded"
      style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}
    >
      <Markdown>{content}</Markdown>
    </div>
  );
}

function scoreColor(score: number): string {
  if (score >= 4) return "var(--success)";
  if (score >= 3) return "var(--warning, #f59e0b)";
  return "var(--error, #ef4444)";
}

const PHASE_LABELS: Record<string, string> = {
  brainstorming: "需求规格",
  ui_design: "UI 设计",
  planning: "架构设计",
  detailed_design: "详细设计",
  implementing: "开发",
  security_audit: "安全审计",
  finishing: "集成验证",
  delivery: "交付部署",
  operations: "持续运营",
  iteration: "版本迭代",
};

function gateDisplayName(gate: GateInfo): string {
  const from = PHASE_LABELS[gate.fromPhase] || gate.fromPhase;
  const to = PHASE_LABELS[gate.toPhase] || gate.toPhase;
  return `${from} → ${to}`;
}

export function GateApprovalModal({ gate, open, onApprove, onReject, onClose, busy, artifact }: Props) {
  const [feedback, setFeedback] = useState("");
  const [activeTab, setActiveTab] = useState<ModalTab>("artifact");

  useEffect(() => {
    if (open && gate) {
      setFeedback("");
      setActiveTab(artifact ? "artifact" : "eval");
    }
  }, [open, gate?.id, artifact]);

  if (!open || !gate) return null;

  const evalResult = gate.evalResult;

  const handleReject = () => {
    if (!feedback.trim()) return;
    onReject(gate.id, feedback.trim());
    setFeedback("");
  };

  const handleApprove = async () => {
    await onApprove(gate.id);
    setFeedback("");
  };

  const tabBtn = (tab: ModalTab, label: string) => (
    <button
      onClick={() => setActiveTab(tab)}
      className="text-xs px-3 py-1.5 rounded-t font-medium transition-colors"
      style={{
        background: activeTab === tab ? "var(--surface-0)" : "var(--surface-3)",
        color: activeTab === tab ? "var(--accent)" : "var(--text-secondary)",
        borderBottom: activeTab === tab ? "2px solid var(--accent)" : "2px solid transparent",
      }}
    >
      {label}
    </button>
  );

  // Formal verification summary
  const structurePassed = evalResult ? evalResult.structureErrors.length === 0 : false;
  const structureTotal = evalResult?.structureTotal ?? 0;
  const structurePassCount = structureTotal - (evalResult?.structureErrors.length ?? 0);
  const threshold = evalResult?.threshold ?? 3.0;
  const scorePassed = evalResult ? evalResult.average >= threshold : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.5)" }}
    >
      <div
        className="w-full max-w-4xl rounded-lg shadow-xl mx-4 flex flex-col"
        style={{
          background: "var(--surface-0)",
          border: "1px solid var(--border)",
          maxHeight: "85vh",
        }}
      >
        {/* Header */}
        <div className="px-5 py-3 border-b flex-shrink-0" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm">🚧</span>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                门禁审批
              </h3>
              {evalResult && (
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                  style={{
                    background: evalResult.passed ? "rgba(22,163,148,0.1)" : "rgba(239,68,68,0.1)",
                    color: evalResult.passed ? "var(--success)" : "var(--error, #ef4444)",
                  }}
                >
                  {evalResult.passed ? "自动通过" : "需人工审批"}
                </span>
              )}
            </div>
            <button
              onClick={onClose}
              className="text-sm px-2 py-1 rounded transition-colors"
              style={{ color: "var(--text-muted)" }}
              onMouseEnter={e => { e.currentTarget.style.color = "var(--text-primary)"; e.currentTarget.style.background = "var(--surface-2)"; }}
              onMouseLeave={e => { e.currentTarget.style.color = "var(--text-muted)"; e.currentTarget.style.background = "transparent"; }}
              title="关闭（可在左侧门禁列表重新打开）"
            >
              ✕
            </button>
          </div>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            {gateDisplayName(gate)}
          </p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-5 pt-2 flex-shrink-0" style={{ background: "var(--surface-1)" }}>
          {artifact && tabBtn("artifact", "产出物")}
          {tabBtn("eval", "验证结果")}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-auto">
          {/* Artifact tab */}
          {activeTab === "artifact" && artifact && (
            <div className="p-4">
              <div className="text-[10px] uppercase tracking-wider font-medium mb-2" style={{ color: "var(--text-muted)" }}>
                {artifact.name} ({artifact.type})
              </div>
              <ArtifactPreview content={artifact.content} type={artifact.type} />
            </div>
          )}

          {/* Eval tab */}
          {activeTab === "eval" && (
            <div className="p-4 space-y-4">
              {/* Formal verification summary card */}
              {evalResult && (
                <div className="p-3 rounded" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                  <div className="text-[10px] uppercase tracking-wider font-medium mb-2" style={{ color: "var(--text-muted)" }}>
                    形式化验证结果
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    {/* Structure check */}
                    <div className="flex flex-col items-center p-2 rounded" style={{ background: "var(--surface-0)" }}>
                      <span
                        className="text-lg mb-1"
                        style={{ color: structurePassed ? "var(--success)" : "var(--error, #ef4444)" }}
                      >
                        {structurePassed ? "✓" : "✗"}
                      </span>
                      <span className="font-medium" style={{ color: "var(--text-primary)" }}>结构验证</span>
                      <span style={{ color: "var(--text-muted)" }}>
                        {structureTotal > 0 ? `${structurePassCount}/${structureTotal} 通过` : "无检查项"}
                      </span>
                    </div>
                    {/* Score check */}
                    <div className="flex flex-col items-center p-2 rounded" style={{ background: "var(--surface-0)" }}>
                      <span
                        className="text-lg mb-1"
                        style={{ color: scorePassed ? "var(--success)" : "var(--error, #ef4444)" }}
                      >
                        {scorePassed ? "✓" : "✗"}
                      </span>
                      <span className="font-medium" style={{ color: "var(--text-primary)" }}>质量评分</span>
                      <span style={{ color: scoreColor(evalResult.average) }}>
                        {evalResult.average.toFixed(1)} / {threshold.toFixed(1)}
                      </span>
                    </div>
                    {/* Test check */}
                    <div className="flex flex-col items-center p-2 rounded" style={{ background: "var(--surface-0)" }}>
                      <span
                        className="text-lg mb-1"
                        style={{ color: evalResult.testResult ? (evalResult.testResult.passed ? "var(--success)" : "var(--error, #ef4444)") : "var(--text-muted)" }}
                      >
                        {evalResult.testResult ? (evalResult.testResult.passed ? "✓" : "✗") : "—"}
                      </span>
                      <span className="font-medium" style={{ color: "var(--text-primary)" }}>测试执行</span>
                      <span style={{ color: "var(--text-muted)" }}>
                        {evalResult.testResult ? (evalResult.testResult.passed ? "通过" : "失败") : "不适用"}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Structure errors detail */}
              {evalResult?.structureErrors && evalResult.structureErrors.length > 0 && (
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                    结构验证错误
                  </div>
                  <ul className="space-y-1">
                    {evalResult.structureErrors.map((err, i) => (
                      <li
                        key={i}
                        className="text-xs px-2 py-1 rounded flex items-start gap-1"
                        style={{ background: "rgba(239,68,68,0.06)", color: "var(--error, #ef4444)" }}
                      >
                        <span className="flex-shrink-0">✗</span>
                        <span>{err}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Scores */}
              {evalResult?.scores && evalResult.scores.length > 0 && (
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-medium mb-2" style={{ color: "var(--text-muted)" }}>
                    评分维度
                  </div>
                  <div className="space-y-2">
                    {evalResult.scores.map((s, i) => (
                      <div
                        key={i}
                        className="p-2 rounded"
                        style={{ background: "var(--surface-2)" }}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                            {s.dimension}
                          </span>
                          <span
                            className="text-xs font-semibold"
                            style={{ color: scoreColor(s.score) }}
                          >
                            {s.score.toFixed(1)} / 5
                          </span>
                        </div>
                        {s.reason && (
                          <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                            {s.reason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Feedback */}
              {evalResult?.feedback && evalResult.feedback !== "门禁通过" && (
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                    评估反馈
                  </div>
                  <pre className="text-xs leading-relaxed p-2 rounded whitespace-pre-wrap" style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
                    {evalResult.feedback}
                  </pre>
                </div>
              )}

              {/* Test output */}
              {evalResult?.testResult && (
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                    测试输出
                  </div>
                  <pre
                    className="text-[10px] p-2 rounded overflow-x-auto whitespace-pre-wrap"
                    style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}
                  >
                    {evalResult.testResult.output}
                  </pre>
                </div>
              )}

              {/* No eval result yet */}
              {!evalResult && (
                <div className="text-xs text-center py-8" style={{ color: "var(--text-muted)" }}>
                  暂无验证结果
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-5 py-3 border-t flex-shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex-1 mr-3">
            <input
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="输入拒绝原因（拒绝时必填）..."
              className="w-full text-xs rounded px-3 py-2 outline-none"
              style={{
                background: "var(--surface-2)",
                color: "var(--text-primary)",
                border: "1px solid var(--border)",
              }}
            />
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button
              onClick={handleReject}
              disabled={busy || !feedback.trim()}
              className="text-xs px-4 py-2 rounded font-medium transition-opacity"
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
              className="text-xs px-4 py-2 rounded font-medium transition-opacity"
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
    </div>
  );
}

export { ArtifactPreview };
export type { ArtifactContent };
