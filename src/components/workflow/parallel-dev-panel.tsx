"use client";

import { useEffect, useState } from "react";

interface ParallelDevTask {
  id: string;
  taskId: string;
  title: string;
  status: "pending" | "running" | "reviewing" | "completed" | "failed";
  assignedAgentId?: string | null;
}

interface ParallelDevStats {
  total: number;
  pending: number;
  running: number;
  reviewing: number;
  completed: number;
  failed: number;
}

interface ParallelDevPanelProps {
  projectId: string;
  workflowRunId: string;
}

export function ParallelDevPanel({ projectId, workflowRunId }: ParallelDevPanelProps) {
  const [tasks, setTasks] = useState<ParallelDevTask[]>([]);
  const [stats, setStats] = useState<ParallelDevStats>({
    total: 0,
    pending: 0,
    running: 0,
    reviewing: 0,
    completed: 0,
    failed: 0,
  });

  useEffect(() => {
    const fetchTasks = async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}/parallel-tasks?runId=${workflowRunId}`);
        if (res.ok) {
          const data = await res.json();
          setTasks(data.tasks || []);
          setStats(data.stats || { total: 0, pending: 0, running: 0, reviewing: 0, completed: 0, failed: 0 });
        }
      } catch (err) {
        console.error("Failed to fetch parallel tasks:", err);
      }
    };

    fetchTasks();
    const interval = setInterval(fetchTasks, 2000);
    return () => clearInterval(interval);
  }, [projectId, workflowRunId]);

  const progress = stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h3 style={styles.title}>并行开发进度</h3>
        <span style={styles.progressBadge}>{progress}%</span>
      </div>

      <div style={styles.progressBar}>
        <div style={{ ...styles.progressFill, width: `${progress}%` }} />
      </div>

      <div style={styles.statsGrid}>
        <Stat label="待处理" value={stats.pending} color="#9ca3af" />
        <Stat label="进行中" value={stats.running} color="#3b82f6" />
        <Stat label="审查中" value={stats.reviewing} color="#f59e0b" />
        <Stat label="已完成" value={stats.completed} color="#10b981" />
        <Stat label="失败" value={stats.failed} color="#ef4444" />
      </div>

      <div style={styles.taskList}>
        {tasks.map((task) => (
          <div key={task.id} style={styles.taskItem}>
            <div style={styles.taskStatusIcon}>{getStatusIcon(task.status)}</div>
            <div style={styles.taskInfo}>
              <div style={styles.taskTitle}>{task.title}</div>
              <div style={styles.taskMeta}>
                {task.assignedAgentId && (
                  <span style={styles.agentLabel}>Agent: {task.assignedAgentId}</span>
                )}
                <span style={{ ...styles.statusBadge, ...getStatusStyle(task.status) }}>
                  {getStatusLabel(task.status)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={styles.statItem}>
      <span style={{ ...styles.statValue, color }}>{value}</span>
      <span style={styles.statLabel}>{label}</span>
    </div>
  );
}

function getStatusIcon(status: string): string {
  const icons: Record<string, string> = {
    pending: "⏳",
    running: "⚙️",
    reviewing: "👀",
    completed: "✅",
    failed: "❌",
  };
  return icons[status] || "❓";
}

function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: "待处理",
    running: "进行中",
    reviewing: "审查中",
    completed: "已完成",
    failed: "失败",
  };
  return labels[status] || status;
}

function getStatusStyle(status: string): { backgroundColor: string; color: string } {
  const styles: Record<string, { backgroundColor: string; color: string }> = {
    pending: { backgroundColor: "#f3f4f6", color: "#6b7280" },
    running: { backgroundColor: "#dbeafe", color: "#2563eb" },
    reviewing: { backgroundColor: "#fef3c7", color: "#d97706" },
    completed: { backgroundColor: "#d1fae5", color: "#059669" },
    failed: { backgroundColor: "#fee2e2", color: "#dc2626" },
  };
  return styles[status] || { backgroundColor: "#f3f4f6", color: "#6b7280" };
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    backgroundColor: "#ffffff",
    borderRadius: "8px",
    padding: "16px",
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.1)",
    marginBottom: "16px",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
  },
  title: {
    margin: 0,
    fontSize: "16px",
    fontWeight: 600,
    color: "#1f2937",
  },
  progressBadge: {
    backgroundColor: "#3b82f6",
    color: "#ffffff",
    padding: "4px 12px",
    borderRadius: "12px",
    fontSize: "14px",
    fontWeight: 600,
  },
  progressBar: {
    height: "8px",
    backgroundColor: "#e5e7eb",
    borderRadius: "4px",
    overflow: "hidden",
    marginBottom: "16px",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#3b82f6",
    transition: "width 0.3s ease",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(5, 1fr)",
    gap: "8px",
    marginBottom: "16px",
  },
  statItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    padding: "8px",
    backgroundColor: "#f9fafb",
    borderRadius: "6px",
  },
  statValue: {
    fontSize: "20px",
    fontWeight: 700,
    marginBottom: "4px",
  },
  statLabel: {
    fontSize: "12px",
    color: "#6b7280",
  },
  taskList: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  taskItem: {
    display: "flex",
    alignItems: "center",
    padding: "12px",
    backgroundColor: "#f9fafb",
    borderRadius: "6px",
    gap: "12px",
  },
  taskStatusIcon: {
    fontSize: "18px",
  },
  taskInfo: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  taskTitle: {
    fontSize: "14px",
    fontWeight: 500,
    color: "#1f2937",
  },
  taskMeta: {
    display: "flex",
    gap: "8px",
    alignItems: "center",
  },
  agentLabel: {
    fontSize: "12px",
    color: "#6b7280",
  },
  statusBadge: {
    fontSize: "11px",
    padding: "2px 8px",
    borderRadius: "10px",
    fontWeight: 500,
  },
};
