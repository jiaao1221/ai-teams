import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Task, FilterState } from '../types';
import {
  getAllTasks,
  addTask,
  updateTask,
  deleteTask,
} from '../lib/db';
import {
  isTaskToday,
  isTaskThisWeek,
  isTaskOverdue,
} from '../lib/date';

interface TaskStore {
  tasks: Task[];
  filter: FilterState;
  isLoading: boolean;
  lastDeleted: Task | null;

  // Actions
  loadTasks: () => Promise<void>;
  createTask: (taskData: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editTask: (id: string, updates: Partial<Task>) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  undoDelete: () => Promise<void>;
  toggleComplete: (id: string) => Promise<void>;
  setFilter: (filter: Partial<FilterState>) => void;
  clearLastDeleted: () => void;
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export const useTaskStore = create<TaskStore>()(
  persist(
    (set, get) => ({
      tasks: [],
      lastDeleted: null,
      isLoading: false,
      filter: {
        status: 'all',
        priority: 'all',
        category: 'all',
        sortBy: 'date',
      },

      loadTasks: async () => {
        set({ isLoading: true });
        try {
          const tasks = await getAllTasks();
          set({ tasks });
        } finally {
          set({ isLoading: false });
        }
      },

      createTask: async (taskData) => {
        const now = new Date().toISOString();
        const newTask: Task = {
          ...taskData,
          id: generateId(),
          createdAt: now,
          updatedAt: now,
        };
        await addTask(newTask);
        set((state) => ({
          tasks: [newTask, ...state.tasks],
        }));
      },

      editTask: async (id, updates) => {
        const task = get().tasks.find((t) => t.id === id);
        if (!task) return;

        const updatedTask = {
          ...task,
          ...updates,
          updatedAt: new Date().toISOString(),
        };
        await updateTask(updatedTask);
        set((state) => ({
          tasks: state.tasks.map((t) => (t.id === id ? updatedTask : t)),
        }));
      },

      removeTask: async (id) => {
        const task = get().tasks.find((t) => t.id === id);
        if (!task) return;

        await deleteTask(id);
        set((state) => ({
          tasks: state.tasks.filter((t) => t.id !== id),
          lastDeleted: task,
        }));

        // Auto clear after 5 seconds
        setTimeout(() => {
          set({ lastDeleted: null });
        }, 5000);
      },

      undoDelete: async () => {
        const { lastDeleted } = get();
        if (!lastDeleted) return;

        await addTask(lastDeleted);
        set((state) => ({
          tasks: [lastDeleted, ...state.tasks],
          lastDeleted: null,
        }));
      },

      toggleComplete: async (id) => {
        const task = get().tasks.find((t) => t.id === id);
        if (!task) return;

        const now = new Date().toISOString();
        const updatedTask = {
          ...task,
          completed: !task.completed,
          completedAt: !task.completed ? now : null,
          updatedAt: now,
        };
        await updateTask(updatedTask);
        set((state) => ({
          tasks: state.tasks.map((t) => (t.id === id ? updatedTask : t)),
        }));
      },

      setFilter: (filter) => {
        set((state) => ({
          filter: { ...state.filter, ...filter },
        }));
      },

      clearLastDeleted: () => {
        set({ lastDeleted: null });
      },
    }),
    {
      name: 'cleartask-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ filter: state.filter }),
    }
  )
);

// Helper function to group tasks
export function groupTasks(tasks: Task[]): { key: string; label: string; tasks: Task[] }[] {
  const highPriority = tasks.filter(
    (t) => !t.completed && t.priority === 'high'
  );
  const today = tasks.filter(
    (t) => !t.completed && t.priority !== 'high' && isTaskToday(t.dueDate)
  );
  const thisWeek = tasks.filter(
    (t) =>
      !t.completed &&
      t.priority !== 'high' &&
      !isTaskToday(t.dueDate) &&
      isTaskThisWeek(t.dueDate)
  );
  const overdue = tasks.filter(
    (t) => !t.completed && isTaskOverdue(t.dueDate)
  );
  const noDate = tasks.filter(
    (t) => !t.completed && !t.dueDate && !isTaskOverdue(t.dueDate) && t.priority !== 'high'
  );
  const completed = tasks.filter((t) => t.completed);

  const groups = [];
  if (highPriority.length > 0) {
    groups.push({ key: 'high', label: '📌 高优先级', tasks: highPriority });
  }
  if (overdue.length > 0) {
    groups.push({ key: 'overdue', label: '⚠️ 逾期', tasks: overdue });
  }
  if (today.length > 0) {
    groups.push({ key: 'today', label: '📋 今日', tasks: today });
  }
  if (thisWeek.length > 0) {
    groups.push({ key: 'week', label: '📅 本周', tasks: thisWeek });
  }
  if (noDate.length > 0) {
    groups.push({ key: 'nodate', label: '📝 无日期', tasks: noDate });
  }
  if (completed.length > 0) {
    groups.push({ key: 'completed', label: '✅ 已完成', tasks: completed });
  }

  return groups;
}

// Helper to filter tasks
export function filterTasks(tasks: Task[], filter: FilterState): Task[] {
  return tasks.filter((task) => {
    if (filter.status === 'active' && task.completed) return false;
    if (filter.status === 'completed' && !task.completed) return false;
    if (filter.priority !== 'all' && task.priority !== filter.priority) return false;
    if (filter.category !== 'all' && task.category !== filter.category) return false;
    return true;
  });
}

// Helper to sort tasks
export function sortTasks(tasks: Task[], sortBy: FilterState['sortBy']): Task[] {
  const priorityOrder = { high: 0, medium: 1, low: 2 };

  return [...tasks].sort((a, b) => {
    if (sortBy === 'priority') {
      if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
        return priorityOrder[a.priority] - priorityOrder[b.priority];
      }
    }
    if (sortBy === 'date') {
      if (a.dueDate && b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}
