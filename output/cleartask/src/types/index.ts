export type Priority = 'high' | 'medium' | 'low';
export type Category = 'work' | 'personal' | 'study' | null;

export interface Task {
  id: string;
  title: string;
  priority: Priority;
  category: Category;
  dueDate: string | null; // ISO date string (date only, no time)
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type FilterStatus = 'all' | 'active' | 'completed';
export type FilterPriority = 'all' | Priority;
export type FilterCategory = 'all' | 'work' | 'personal' | 'study';

export interface FilterState {
  status: FilterStatus;
  priority: FilterPriority;
  category: FilterCategory;
  sortBy: 'date' | 'priority' | 'created';
}

export interface TaskGroup {
  key: string;
  label: string;
  tasks: Task[];
  collapsed?: boolean;
}

export const CATEGORY_LABELS: Record<string, string> = {
  work: '工作',
  personal: '个人',
  study: '学习',
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  high: '高',
  medium: '中',
  low: '低',
};

export const CATEGORY_COLORS: Record<string, string> = {
  work: 'bg-blue-100 text-blue-700',
  personal: 'bg-green-100 text-green-700',
  study: 'bg-purple-100 text-purple-700',
};
