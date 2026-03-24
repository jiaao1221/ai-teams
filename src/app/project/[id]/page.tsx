"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import { PhaseSidebar } from "@/components/workflow/phase-sidebar";
import { AgentPanel } from "@/components/workflow/agent-panel";
import { WorkflowCanvas } from "@/components/workflow/canvas";
import { ChatPanel } from "@/components/workflow/chat-panel";
import { GateApprovalModal, ArtifactPreview } from "@/components/workflow/gate-approval-modal";
import type { ArtifactContent } from "@/components/workflow/gate-approval-modal";
import { useSSE } from "@/hooks/use-sse";

interface Project { id: string; name: string; phase: string; workflowId: string | null; }
interface ArtifactSummary { id: string; type: string; name: string; createdAt: string; }
interface ArtifactFull { id: string; type: string; name: string; content: string; createdAt: string; }
interface Workflow { id: string; status: string; }
interface ChatMessage { role: string; content: string; }
interface GateJudgeScore { dimension: string; score: number; reason: string; }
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
interface GateInfo { id: string; name: string; status: string; fromPhase: string; toPhase: string; evalResult?: EvalResult | null; }

const PHASE_ARTIFACT_TYPE: Record<string, string> = {
  brainstorming: "spec",
  ui_design: "ui_design",
  planning: "plan",
  detailed_design: "plan",
  implementing: "code",
  security_audit: "review",
  finishing: "report",
};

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

type ViewTab = "canvas" | "chat" | "artifacts" | "monitor";

// Toast notification
function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3000);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div
      className="fixed top-14 left-1/2 -translate-x-1/2 z-[60] text-xs px-4 py-2 rounded-lg shadow-lg animate-fade-in"
      style={{ background: "var(--surface-1)", color: "var(--text-primary)", border: "1px solid var(--border)" }}
    >
      {message}
    </div>
  );
}

export default function ProjectPage() {
  const params = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [artifacts, setArtifacts] = useState<ArtifactSummary[]>([]);
  const [workflowStatus, setWorkflowStatus] = useState<string>("idle");
  const [running, setRunning] = useState(false);
  const [activeTab, setActiveTab] = useState<ViewTab>("canvas");

  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [readyToGenerate, setReadyToGenerate] = useState(false);
  const [chatSending, setChatSending] = useState(false);

  // Gate state
  const [gates, setGates] = useState<GateInfo[]>([]);
  const [selectedGate, setSelectedGate] = useState<GateInfo | null>(null);
  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateArtifact, setGateArtifact] = useState<ArtifactContent | null>(null);
  const [dismissedGateId, setDismissedGateId] = useState<string | null>(null);

  // Artifact viewer state
  const [viewingArtifact, setViewingArtifact] = useState<ArtifactFull | null>(null);

  // Toast state
  const [toast, setToast] = useState<string | null>(null);

  // Progress indicator
  const [progressMsg, setProgressMsg] = useState<string | null>(null);

  // Ref to track latest artifacts for SSE handler
  const artifactsRef = useRef<ArtifactSummary[]>([]);

  // Ref to track gate modal state for polling closure
  const gateModalOpenRef = useRef(false);

  // Update refs in effect to avoid render-phase updates
  useEffect(() => {
    artifactsRef.current = artifacts;
  }, [artifacts]);

  useEffect(() => {
    gateModalOpenRef.current = gateModalOpen;
  }, [gateModalOpen]);

  // SSE - connect when workflow is running or paused
  const sseUrl = project?.workflowId && (workflowStatus === "running" || workflowStatus === "paused")
    ? `/api/workflows/${project.workflowId}/events/stream`
    : null;

  // Helper: fetch fresh artifacts list then find and return content for a phase
  const fetchGateArtifact = useCallback(async (phase: string, projectId?: string, retryCount = 3): Promise<ArtifactContent | null> => {
    const pid = projectId || project?.id;
    if (!pid) return null;
    const artifactType = PHASE_ARTIFACT_TYPE[phase];
    if (!artifactType) return null;
    // Fetch fresh artifacts list to avoid stale state, with retry
    for (let i = 0; i < retryCount; i++) {
      try {
        const listRes = await fetch(`/api/projects/${pid}/artifacts`);
        if (!listRes.ok) return null;
        const freshArtifacts: ArtifactSummary[] = await listRes.json();
        setArtifacts(freshArtifacts);
        const match = freshArtifacts.find(a => a.type === artifactType);
        if (match) {
          const res = await fetch(`/api/projects/${pid}/artifacts/${match.id}`);
          if (res.ok) {
            const full: ArtifactFull = await res.json();
            return { content: full.content, type: full.type, name: full.name } as ArtifactContent;
          }
        }
        // If no match found, wait a bit and retry
        if (i < retryCount - 1) {
          await new Promise(r => setTimeout(r, 1000));
        }
      } catch { /* ignore */ }
    }
    return null;
  }, [project?.id]);

  const handleSSEEvent = useCallback((event: { type: string; payload: Record<string, unknown> }) => {
    if (event.type === "brainstorm_chat_started") {
      setActiveTab("chat");
      setProgressMsg(null);
      if (project?.workflowId) {
        fetch(`/api/workflows/${project.workflowId}/chat`)
          .then(r => r.ok ? r.json() : null)
          .then(data => {
            if (data) {
              setChatMessages(data.messages || []);
              setReadyToGenerate(data.readyToGenerate || false);
            }
          })
          .catch(() => {});
      }
    } else if (event.type === "gate_waiting_human") {
      const gateId = event.payload.gateId as string;
      setProgressMsg(null);
      if (project?.workflowId) {
        fetch(`/api/workflows/${project.workflowId}/gates`)
          .then(r => r.ok ? r.json() : [])
          .then(async (gateList: GateInfo[]) => {
            setGates(gateList);
            const waiting = gateList.find(g => g.id === gateId);
            if (waiting) {
              setSelectedGate(waiting);
              // Fetch the artifact produced by the fromPhase (the output being evaluated by the gate)
              const art = await fetchGateArtifact(waiting.fromPhase);
              setGateArtifact(art);
              setGateModalOpen(true);
            }
          })
          .catch(() => {});
      }
    } else if (event.type === "phase_started") {
      const phase = event.payload.phase as string | undefined;
      const label = phase ? PHASE_LABELS[phase] || phase : "";
      setProgressMsg(label ? `正在执行：${label}...` : null);
      setToast(label ? `进入阶段：${label}` : null);
      if (params.id) {
        fetch(`/api/projects/${params.id}`)
          .then(r => r.ok ? r.json() : null)
          .then(p => { if (p) setProject(p); })
          .catch(() => {});
      }
    } else if (event.type === "phase_completed") {
      setProgressMsg(null);
      if (params.id) {
        fetch(`/api/projects/${params.id}`)
          .then(r => r.ok ? r.json() : null)
          .then(p => { if (p) setProject(p); })
          .catch(() => {});
      }
    } else if (event.type === "workflow_completed") {
      setWorkflowStatus("completed");
      setRunning(false);
      setProgressMsg(null);
      setToast("工作流执行完成");
    } else if (event.type === "workflow_failed" || event.type === "workflow_stopped") {
      setWorkflowStatus("failed");
      setRunning(false);
      setProgressMsg(null);
    }
  }, [project?.workflowId, params.id, fetchGateArtifact]);

  useSSE({ url: sseUrl, onEvent: handleSSEEvent });

  // Start workflow
  const startWorkflow = async () => {
    if (!project?.workflowId || running) return;
    setRunning(true);
    const agentsRes = await fetch("/api/agents");
    const agents = agentsRes.ok ? await agentsRes.json() : [];
    if (agents.length === 0) {
      await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Default Agent", role: "developer",
          systemPrompt: "You are a helpful AI assistant. Keep responses concise.",
          llmConfig: { provider: "anthropic", model: "kimi-k2.5", temperature: 0.7, maxTokens: 8192 },
          tools: [],
        }),
      });
    }
    const res = await fetch(`/api/workflows/${project.workflowId}/run`, { method: "POST" });
    if (res.ok) {
      setWorkflowStatus("paused");
      setActiveTab("chat");
      try {
        const chatRes = await fetch(`/api/workflows/${project.workflowId}/chat`);
        if (chatRes.ok) {
          const data = await chatRes.json();
          setChatMessages(data.messages || []);
          setReadyToGenerate(data.readyToGenerate || false);
        }
      } catch { /* ignore */ }
    } else {
      setRunning(false);
    }
  };

  // Stop workflow
  const stopWorkflow = async () => {
    if (!project?.workflowId) return;
    try {
      const res = await fetch(`/api/workflows/${project.workflowId}/stop`, { method: "POST" });
      if (res.ok) {
        setWorkflowStatus("failed");
        setRunning(false);
        setGateModalOpen(false);
        setSelectedGate(null);
        setGateArtifact(null);
        setProgressMsg(null);
        setToast("工作流已终止");
      }
    } catch { /* ignore */ }
  };

  // Chat handlers
  const handleChatSend = async (message: string) => {
    if (!project?.workflowId || chatSending) return;
    setChatSending(true);
    setChatMessages(prev => [...prev, { role: "user", content: message }]);
    try {
      const res = await fetch(`/api/workflows/${project.workflowId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (res.ok) {
        const data = await res.json();
        setChatMessages(prev => [...prev, { role: "assistant", content: data.reply }]);
        setReadyToGenerate(data.readyToGenerate);
      }
    } catch { /* ignore */ }
    setChatSending(false);
  };

  const handleGenerate = async () => {
    if (!project?.workflowId || chatSending) return;
    setChatSending(true);
    setProgressMsg("正在生成设计文档...");
    try {
      const res = await fetch(`/api/workflows/${project.workflowId}/chat/generate`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setWorkflowStatus(data.status || "running");
        setActiveTab("canvas");
      }
    } catch { /* ignore */ }
    setChatSending(false);
  };

  const handleManualReady = async () => {
    if (!project?.workflowId || chatSending) return;
    try {
      const res = await fetch(`/api/workflows/${project.workflowId}/chat/ready`, { method: "POST" });
      if (res.ok) {
        setReadyToGenerate(true);
        setToast("已标记为可生成状态，点击生成按钮继续");
      }
    } catch { /* ignore */ }
  };

  // Gate handlers
  const handleGateApprove = async (gateId: string) => {
    if (!project?.workflowId) return;
    setGateBusy(true);
    const gate = selectedGate;
    try {
      const res = await fetch(`/api/workflows/${project.workflowId}/gates/${gateId}/approve`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setGateModalOpen(false);
        setSelectedGate(null);
        setGateArtifact(null);
        setWorkflowStatus(data.status || "running");
        const toLabel = gate?.toPhase ? PHASE_LABELS[gate.toPhase] || gate.toPhase : "";
        setToast(toLabel ? `门禁通过，进入：${toLabel}` : "门禁已通过");
        if (data.status === "running" || data.status === "paused") {
          setProgressMsg(toLabel ? `正在执行：${toLabel}...` : null);
        }
        // Refresh project and check if a new gate is already waiting
        const [pRes, gatesRes] = await Promise.all([
          fetch(`/api/projects/${params.id}`),
          fetch(`/api/workflows/${project.workflowId}/gates`),
        ]);
        if (pRes.ok) setProject(await pRes.json());
        if (gatesRes.ok) {
          const freshGates: GateInfo[] = await gatesRes.json();
          setGates(freshGates);
          const newWaiting = freshGates.find(g => g.status === "waiting_human" && g.id !== gateId);
          if (newWaiting) {
            const art = await fetchGateArtifact(newWaiting.fromPhase);
            setSelectedGate(newWaiting);
            setGateArtifact(art);
            setGateModalOpen(true);
            setProgressMsg(null);
          }
        }
      }
    } catch { /* ignore */ }
    setGateBusy(false);
  };

  const handleGateReject = async (gateId: string, feedback: string) => {
    if (!project?.workflowId) return;
    setGateBusy(true);
    const gate = selectedGate;
    try {
      const res = await fetch(`/api/workflows/${project.workflowId}/gates/${gateId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedback }),
      });
      if (res.ok) {
        const data = await res.json();
        setGateModalOpen(false);
        setSelectedGate(null);
        setGateArtifact(null);
        setWorkflowStatus(data.status || "paused");
        const fromLabel = gate?.fromPhase ? PHASE_LABELS[gate.fromPhase] || gate.fromPhase : "";
        setToast(fromLabel ? `门禁拒绝，重新执行：${fromLabel}` : "门禁已拒绝");
        if (data.status === "running" || data.status === "paused") {
          setProgressMsg(fromLabel ? `正在重新执行：${fromLabel}...` : null);
        }
      }
    } catch { /* ignore */ }
    setGateBusy(false);
  };

  const handleGateClick = async (gate: { id?: string; name: string; status: string; fromPhase?: string }) => {
    if (gate.status === "waiting_human" && gate.id) {
      const full = gates.find(g => g.id === gate.id);
      if (full) {
        setDismissedGateId(null); // Clear dismiss so it won't be blocked
        setSelectedGate(full);
        const art = await fetchGateArtifact(full.fromPhase);
        setGateArtifact(art);
        setGateModalOpen(true);
      }
    }
  };

  // Artifact click handler
  const handleArtifactClick = async (artifact: { id: string; type: string; name: string }) => {
    if (!project?.id) return;
    try {
      const res = await fetch(`/api/projects/${project.id}/artifacts/${artifact.id}`);
      if (res.ok) {
        const full: ArtifactFull = await res.json();
        setViewingArtifact(full);
        setActiveTab("artifacts");
      }
    } catch { /* ignore */ }
  };

  // Initial load
  useEffect(() => {
    if (!params.id) return;
    const id = params.id;
    const load = async () => {
      const [pRes, aRes] = await Promise.all([
        fetch(`/api/projects/${id}`),
        fetch(`/api/projects/${id}/artifacts`),
      ]);
      if (pRes.ok) {
        const p = await pRes.json();
        setProject(p);
        if (p.workflowId) {
          const [wfRes, gatesRes] = await Promise.all([
            fetch(`/api/workflows/${p.workflowId}`),
            fetch(`/api/workflows/${p.workflowId}/gates`),
          ]);
          if (wfRes.ok) {
            const wf: Workflow = await wfRes.json();
            setWorkflowStatus(wf.status);
            if (wf.status === "running" || wf.status === "paused") setRunning(true);
            if (p.phase === "brainstorming" && (wf.status === "paused" || wf.status === "running")) {
              const chatRes = await fetch(`/api/workflows/${p.workflowId}/chat`);
              if (chatRes.ok) {
                const chatData = await chatRes.json();
                setChatMessages(chatData.messages || []);
                setReadyToGenerate(chatData.readyToGenerate || false);
                setActiveTab("chat");
              }
            }
          }
          if (gatesRes.ok) setGates(await gatesRes.json());
        }
      }
      if (aRes.ok) setArtifacts(await aRes.json());
    };
    load().catch(() => {});
  }, [params.id]);

  // Polling every 3s while workflow is running or paused
  useEffect(() => {
    if (!project?.workflowId) return;
    if (workflowStatus === "completed" || workflowStatus === "failed" || workflowStatus === "idle") return;
    const id = params.id;
    const wfId = project.workflowId;

    const interval = setInterval(() => {
      const poll = async () => {
        let latestArts: ArtifactSummary[] = [];
        const [pRes, aRes, wfRes, gatesRes] = await Promise.all([
          fetch(`/api/projects/${id}`),
          fetch(`/api/projects/${id}/artifacts`),
          fetch(`/api/workflows/${wfId}`),
          fetch(`/api/workflows/${wfId}/gates`),
        ]);
        if (pRes.ok) setProject(await pRes.json());
        if (aRes.ok) {
          const freshArts: ArtifactSummary[] = await aRes.json();
          setArtifacts(freshArts);
          // Store for gate artifact lookup below
          latestArts = freshArts;
        }
        if (gatesRes.ok) {
          const freshGates: GateInfo[] = await gatesRes.json();
          setGates(freshGates);
          // Auto-open modal for new waiting_human gates
          const waitingGate = freshGates.find(g => g.status === "waiting_human");
          if (waitingGate && !gateModalOpenRef.current && waitingGate.id !== dismissedGateId) {
            setSelectedGate(waitingGate);
            setProgressMsg(null);
            // Fetch artifact for this gate - use fromPhase (the artifact being evaluated)
            const artType = PHASE_ARTIFACT_TYPE[waitingGate.fromPhase];
            if (artType) {
              const matchArt = latestArts.find((a: ArtifactSummary) => a.type === artType);
              if (matchArt) {
                try {
                  const artRes = await fetch(`/api/projects/${id}/artifacts/${matchArt.id}`);
                  if (artRes.ok) {
                    const full: ArtifactFull = await artRes.json();
                    setGateArtifact({ content: full.content, type: full.type, name: full.name });
                  }
                } catch {}
              }
            }
            setGateModalOpen(true);
          }
        }
        if (wfRes.ok) {
          const wf: Workflow = await wfRes.json();
          setWorkflowStatus(wf.status);
          if (wf.status === "completed" || wf.status === "failed") {
            setRunning(false);
            clearInterval(interval);
          }
        }
      };
      poll().catch(() => {});
    }, 3000);

    return () => clearInterval(interval);
  }, [project?.workflowId, workflowStatus, params.id]);

  if (!project) return <div className="flex-1 flex items-center justify-center" style={{ color: 'var(--text-muted)' }}>Loading...</div>;

  const tabStyle = (tab: ViewTab) =>
    activeTab === tab
      ? `text-xs px-2 py-1 rounded border`
      : `text-xs px-2 py-1 rounded`;

  const tabInlineStyle = (tab: ViewTab) =>
    activeTab === tab
      ? { background: 'var(--surface-2)', color: 'var(--accent)', borderColor: 'var(--accent)' }
      : { background: 'var(--surface-2)', color: 'var(--text-secondary)', borderColor: 'transparent' };

  const canStart = !running && workflowStatus !== "running" && workflowStatus !== "completed" && workflowStatus !== "paused";

  return (
    <div className="flex-1 flex">
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
      <PhaseSidebar currentPhase={project.phase} gates={gates} artifacts={artifacts} onGateClick={handleGateClick} onArtifactClick={handleArtifactClick} />
      <div className="flex-1 relative" style={{ background: 'var(--surface-0)' }}>
        <div className="absolute top-2 left-2 flex gap-1 z-10">
          <button className={tabStyle("canvas")} style={tabInlineStyle("canvas")} onClick={() => setActiveTab("canvas")}>Canvas</button>
          <button className={tabStyle("chat")} style={tabInlineStyle("chat")} onClick={() => setActiveTab("chat")}>Chat</button>
          <button className={tabStyle("artifacts")} style={tabInlineStyle("artifacts")} onClick={() => setActiveTab("artifacts")}>Artifacts</button>
          <button className={tabStyle("monitor")} style={tabInlineStyle("monitor")} onClick={() => setActiveTab("monitor")}>Monitor</button>
        </div>
        <div className="absolute top-2 right-2 flex gap-2 items-center z-10">
          {progressMsg && (
            <span className="text-xs animate-pulse" style={{ color: 'var(--accent)' }}>{progressMsg}</span>
          )}
          {!progressMsg && workflowStatus === "running" && (
            <span className="text-xs animate-pulse" style={{ color: 'var(--warning)' }}>运行中...</span>
          )}
          {!progressMsg && workflowStatus === "paused" && (
            <span className="text-xs" style={{ color: 'var(--warning)' }}>等待操作</span>
          )}
          {workflowStatus === "completed" && (
            <span className="text-xs" style={{ color: 'var(--success)' }}>已完成</span>
          )}
          {workflowStatus === "failed" && (
            <span className="text-xs" style={{ color: 'var(--error)' }}>已终止</span>
          )}
          {(workflowStatus === "running" || workflowStatus === "paused") && (
            <button
              onClick={stopWorkflow}
              className="text-xs px-3 py-1.5 rounded font-medium transition-opacity"
              style={{ background: "var(--error, #ef4444)", color: "#fff" }}
            >
              终止
            </button>
          )}
          <button
            onClick={startWorkflow}
            disabled={!canStart}
            className="btn btn-primary text-xs disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {workflowStatus === "completed" ? "已完成" : canStart ? "运行工作流" : workflowStatus === "running" ? "运行中" : "已暂停"}
          </button>
        </div>
        {activeTab === "canvas" && (
          <WorkflowCanvas currentPhase={project.phase} workflowStatus={workflowStatus} gates={gates} onGateClick={handleGateClick} />
        )}
        {activeTab === "chat" && (
          <div className="absolute inset-0 top-10">
            <ChatPanel
              messages={chatMessages}
              readyToGenerate={readyToGenerate}
              onSend={handleChatSend}
              onGenerate={handleGenerate}
              onManualReady={handleManualReady}
              sending={chatSending}
            />
          </div>
        )}
        {activeTab === "artifacts" && (
          <div className="absolute inset-0 top-10 flex">
            {/* Artifact list */}
            <div className="w-48 border-r overflow-y-auto p-3 space-y-1 flex-shrink-0" style={{ borderColor: 'var(--border)' }}>
              {artifacts.length === 0 ? (
                <p className="text-xs text-center py-8" style={{ color: 'var(--text-muted)' }}>暂无产出物</p>
              ) : artifacts.map(a => (
                <button
                  key={a.id}
                  onClick={() => handleArtifactClick(a)}
                  className="w-full text-left px-2 py-1.5 rounded text-xs transition-colors"
                  style={{
                    background: viewingArtifact?.id === a.id ? 'var(--surface-2)' : 'transparent',
                    color: viewingArtifact?.id === a.id ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <span className="mr-1">{a.type === "code" ? "💻" : a.type === "spec" ? "📝" : a.type === "plan" ? "📋" : a.type === "ui_design" ? "🎨" : "📄"}</span>
                  <span className="truncate">{a.name}</span>
                </button>
              ))}
            </div>
            {/* Artifact content */}
            <div className="flex-1 overflow-auto">
              {viewingArtifact ? (
                <div className="h-full p-4">
                  <div className="text-xs font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
                    {viewingArtifact.name}
                  </div>
                  <div style={{ height: 'calc(100% - 28px)' }}>
                    <ArtifactPreview content={viewingArtifact.content} type={viewingArtifact.type} />
                  </div>
                </div>
              ) : (
                <div className="h-full flex items-center justify-center">
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>选择一个产出物查看</span>
                </div>
              )}
            </div>
          </div>
        )}
        {activeTab === "monitor" && (
          <div className="absolute inset-0 top-10 flex items-center justify-center">
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>监控面板（开发中）</span>
          </div>
        )}
      </div>
      <AgentPanel agents={[]} logs={[]} />
      <GateApprovalModal
        gate={selectedGate}
        open={gateModalOpen}
        onApprove={handleGateApprove}
        onReject={handleGateReject}
        onClose={() => { setDismissedGateId(selectedGate?.id || null); setGateModalOpen(false); setSelectedGate(null); setGateArtifact(null); }}
        busy={gateBusy}
        artifact={gateArtifact}
      />
    </div>
  );
}
