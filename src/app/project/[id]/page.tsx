"use client";
import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import { PhaseSidebar } from "@/components/workflow/phase-sidebar";
import { AgentPanel } from "@/components/workflow/agent-panel";
import { WorkflowCanvas } from "@/components/workflow/canvas";
import { ChatPanel } from "@/components/workflow/chat-panel";
import { GateApprovalModal } from "@/components/workflow/gate-approval-modal";
import { useSSE } from "@/hooks/use-sse";

interface Project { id: string; name: string; phase: string; workflowId: string | null; }
interface Artifact { id: string; type: string; name: string; createdAt: string; }
interface Workflow { id: string; status: string; }
interface ChatMessage { role: string; content: string; }
interface GateInfo { id: string; name: string; status: string; fromPhase: string; toPhase: string; evalResult?: { summary?: string; scores?: Record<string, number>; structureErrors?: string[]; testOutput?: string } | null; }

type ViewTab = "canvas" | "chat" | "artifacts" | "monitor";

export default function ProjectPage() {
  const params = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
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

  // SSE - connect when workflow is running or paused
  const sseUrl = project?.workflowId && (workflowStatus === "running" || workflowStatus === "paused")
    ? `/api/workflows/${project.workflowId}/events/stream`
    : null;

  const handleSSEEvent = useCallback((event: { type: string; payload: Record<string, unknown> }) => {
    if (event.type === "brainstorm_chat_started") {
      setActiveTab("chat");
      // Fetch initial chat state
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
      if (project?.workflowId) {
        fetch(`/api/workflows/${project.workflowId}/gates`)
          .then(r => r.ok ? r.json() : [])
          .then((gateList: GateInfo[]) => {
            setGates(gateList);
            const waiting = gateList.find(g => g.id === gateId);
            if (waiting) {
              setSelectedGate(waiting);
              setGateModalOpen(true);
            }
          })
          .catch(() => {});
      }
    } else if (event.type === "phase_started" || event.type === "phase_completed") {
      // Refresh project to get updated phase
      if (params.id) {
        fetch(`/api/projects/${params.id}`)
          .then(r => r.ok ? r.json() : null)
          .then(p => { if (p) setProject(p); })
          .catch(() => {});
      }
    } else if (event.type === "workflow_completed") {
      setWorkflowStatus("completed");
      setRunning(false);
    } else if (event.type === "workflow_failed") {
      setWorkflowStatus("failed");
      setRunning(false);
    }
  }, [project?.workflowId, params.id]);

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
          llmConfig: { provider: "anthropic", model: "claude-sonnet-4-6", temperature: 0.7, maxTokens: 1024 },
          tools: [],
        }),
      });
    }
    const res = await fetch(`/api/workflows/${project.workflowId}/run`, { method: "POST" });
    if (res.ok) {
      setWorkflowStatus("paused");
      // runner.start() pauses at brainstorming immediately — switch to chat
      setActiveTab("chat");
      // Fetch initial chat state (SSE event was emitted before we connected)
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

  // Gate handlers
  const handleGateApprove = async (gateId: string) => {
    if (!project?.workflowId) return;
    setGateBusy(true);
    try {
      const res = await fetch(`/api/workflows/${project.workflowId}/gates/${gateId}/approve`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setGateModalOpen(false);
        setSelectedGate(null);
        setWorkflowStatus(data.status || "running");
      }
    } catch { /* ignore */ }
    setGateBusy(false);
  };

  const handleGateReject = async (gateId: string, feedback: string) => {
    if (!project?.workflowId) return;
    setGateBusy(true);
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
        setWorkflowStatus(data.status || "paused");
      }
    } catch { /* ignore */ }
    setGateBusy(false);
  };

  const handleGateClick = (gate: { id?: string; name: string; status: string }) => {
    if (gate.status === "waiting_human" && gate.id) {
      const full = gates.find(g => g.id === gate.id);
      if (full) {
        setSelectedGate(full);
        setGateModalOpen(true);
      }
    }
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
        // If workflow exists, fetch its status and gates
        if (p.workflowId) {
          const [wfRes, gatesRes] = await Promise.all([
            fetch(`/api/workflows/${p.workflowId}`),
            fetch(`/api/workflows/${p.workflowId}/gates`),
          ]);
          if (wfRes.ok) {
            const wf: Workflow = await wfRes.json();
            setWorkflowStatus(wf.status);
            if (wf.status === "running" || wf.status === "paused") setRunning(true);
            // If brainstorming and paused/running, load chat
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
        const [pRes, aRes, wfRes, gatesRes] = await Promise.all([
          fetch(`/api/projects/${id}`),
          fetch(`/api/projects/${id}/artifacts`),
          fetch(`/api/workflows/${wfId}`),
          fetch(`/api/workflows/${wfId}/gates`),
        ]);
        if (pRes.ok) setProject(await pRes.json());
        if (aRes.ok) setArtifacts(await aRes.json());
        if (gatesRes.ok) setGates(await gatesRes.json());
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

  const isDisabled = running || workflowStatus === "running" || workflowStatus === "completed" || workflowStatus === "paused";

  return (
    <div className="flex-1 flex">
      <PhaseSidebar currentPhase={project.phase} gates={gates} artifacts={artifacts} onGateClick={handleGateClick} />
      <div className="flex-1 relative" style={{ background: 'var(--surface-0)' }}>
        <div className="absolute top-2 left-2 flex gap-1 z-10">
          <button className={tabStyle("canvas")} style={tabInlineStyle("canvas")} onClick={() => setActiveTab("canvas")}>Canvas</button>
          <button className={tabStyle("chat")} style={tabInlineStyle("chat")} onClick={() => setActiveTab("chat")}>Chat</button>
          <button className={tabStyle("monitor")} style={tabInlineStyle("monitor")} onClick={() => setActiveTab("monitor")}>Monitor</button>
        </div>
        <div className="absolute top-2 right-2 flex gap-2 items-center z-10">
          {workflowStatus === "running" && (
            <span className="text-xs animate-pulse" style={{ color: 'var(--warning)' }}>运行中...</span>
          )}
          {workflowStatus === "paused" && (
            <span className="text-xs animate-pulse" style={{ color: 'var(--warning)' }}>已暂停</span>
          )}
          {workflowStatus === "completed" && (
            <span className="text-xs" style={{ color: 'var(--success)' }}>已完成</span>
          )}
          {workflowStatus === "failed" && (
            <span className="text-xs" style={{ color: 'var(--error)' }}>失败</span>
          )}
          <button
            onClick={startWorkflow}
            disabled={isDisabled}
            className="btn btn-primary text-xs disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {workflowStatus === "running" ? "运行中" : workflowStatus === "paused" ? "已暂停" : workflowStatus === "completed" ? "已完成" : "运行工作流"}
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
              sending={chatSending}
            />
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
        busy={gateBusy}
      />
    </div>
  );
}