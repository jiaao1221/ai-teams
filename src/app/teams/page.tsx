'use client';

import { useEffect, useState } from 'react';

interface Task {
  id: string;
  title: string;
  status: 'pending' | 'running' | 'reviewing' | 'completed' | 'failed';
  assignedAgent?: string;
  priority: number;
}

interface Agent {
  id: string;
  type: 'developer' | 'reviewer';
  status: 'idle' | 'busy' | 'offline';
  capabilities: string[];
  currentTasks: string[];
}

interface Stats {
  totalTasks: number;
  pending: number;
  running: number;
  reviewing: number;
  completed: number;
  failed: number;
  progress: number;
  agents: {
    total: number;
    idle: number;
    busy: number;
    offline: number;
  };
}

export default function TeamsDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/teams');
      const data = await res.json();
      if (data.success) {
        setStats(data.data);
        setAgents(data.data.agents);
      }
    } catch (err) {
      console.error('Failed to fetch status:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSchedule = async () => {
    try {
      const res = await fetch('/api/teams/schedule', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        fetchStatus();
      }
    } catch (err) {
      console.error('Failed to schedule:', err);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--surface-0)] text-[var(--text-primary)] p-8">
        <div className="max-w-7xl mx-auto">
          <h1 className="text-3xl font-bold mb-8">并行开发 Teams 面板</h1>
          <div className="animate-pulse">加载中...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--surface-0)] text-[var(--text-primary)] p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">并行开发 Teams 面板</h1>
          <button
            onClick={handleSchedule}
            className="px-4 py-2 bg-[var(--accent)] text-white rounded-lg hover:opacity-90 transition-opacity"
          >
            调度任务
          </button>
        </div>

        {/* 统计卡片 */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4 mb-8">
            <StatCard title="总任务" value={stats.totalTasks} color="bg-gray-500" />
            <StatCard title="待处理" value={stats.pending} color="bg-yellow-500" />
            <StatCard title="进行中" value={stats.running} color="bg-blue-500" />
            <StatCard title="审查中" value={stats.reviewing} color="bg-purple-500" />
            <StatCard title="已完成" value={stats.completed} color="bg-green-500" />
            <StatCard title="失败" value={stats.failed} color="bg-red-500" />
            <StatCard title="进度" value={`${stats.progress}%`} color="bg-teal-500" />
          </div>
        )}

        {/* Agent状态 */}
        <div className="mb-8">
          <h2 className="text-xl font-semibold mb-4">Agent 状态</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {agents.map((agent) => (
              <div
                key={agent.id}
                className="p-4 rounded-lg bg-[var(--surface-1)] border border-[var(--border-color)]"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-medium">{agent.id}</span>
                  <span
                    className={`px-2 py-1 text-xs rounded-full ${
                      agent.status === 'idle'
                        ? 'bg-green-500/20 text-green-600'
                        : agent.status === 'busy'
                        ? 'bg-blue-500/20 text-blue-600'
                        : 'bg-gray-500/20 text-gray-600'
                    }`}
                  >
                    {agent.status === 'idle' ? '空闲' : agent.status === 'busy' ? '忙碌' : '离线'}
                  </span>
                </div>
                <div className="text-sm text-[var(--text-secondary)] mb-2">
                  类型: {agent.type === 'developer' ? '开发者' : '审查者'}
                </div>
                <div className="flex flex-wrap gap-1">
                  {agent.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="px-2 py-0.5 text-xs rounded bg-[var(--surface-2)]"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
                {agent.currentTasks.length > 0 && (
                  <div className="mt-2 text-sm">
                    <span className="text-[var(--text-secondary)]">当前任务: </span>
                    {agent.currentTasks.join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 使用说明 */}
        <div className="p-4 rounded-lg bg-[var(--surface-1)] border border-[var(--border-color)]">
          <h2 className="text-lg font-semibold mb-2">使用说明</h2>
          <ul className="list-disc list-inside text-[var(--text-secondary)] space-y-1">
            <li>点击"调度任务"按钮将待处理任务分配给空闲Agent</li>
            <li>每个Agent有特定的能力标签，只能处理匹配的任务</li>
            <li>任务完成后自动进入审查阶段</li>
            <li>审查通过后任务标记为完成</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  color,
}: {
  title: string;
  value: number | string;
  color: string;
}) {
  return (
    <div className="p-4 rounded-lg bg-[var(--surface-1)] border border-[var(--border-color)]">
      <div className={`w-2 h-8 ${color} rounded-full mb-2`} />
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-sm text-[var(--text-secondary)]">{title}</div>
    </div>
  );
}
