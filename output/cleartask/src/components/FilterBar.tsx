import { Filter, ArrowUpDown } from 'lucide-react';
import { useTaskStore } from '../stores/taskStore';
import type { FilterStatus, FilterPriority, FilterCategory } from '../types';

export function FilterBar() {
  const filter = useTaskStore((state) => state.filter);
  const setFilter = useTaskStore((state) => state.setFilter);

  return (
    <div className="flex flex-wrap items-center gap-3 p-4 bg-white rounded-xl border border-gray-100 shadow-sm">
      <div className="flex items-center gap-2 text-gray-500">
        <Filter size={18} />
        <span className="text-sm font-medium">筛选</span>
      </div>

      {/* Status Filter */}
      <select
        value={filter.status}
        onChange={(e) => setFilter({ status: e.target.value as FilterStatus })}
        className="px-3 py-1.5 bg-gray-100 rounded-lg text-sm border-0 focus:ring-2 focus:ring-blue-500"
      >
        <option value="all">全部状态</option>
        <option value="active">进行中</option>
        <option value="completed">已完成</option>
      </select>

      {/* Priority Filter */}
      <select
        value={filter.priority}
        onChange={(e) => setFilter({ priority: e.target.value as FilterPriority })}
        className="px-3 py-1.5 bg-gray-100 rounded-lg text-sm border-0 focus:ring-2 focus:ring-blue-500"
      >
        <option value="all">全部优先级</option>
        <option value="high">高</option>
        <option value="medium">中</option>
        <option value="low">低</option>
      </select>

      {/* Category Filter */}
      <select
        value={filter.category}
        onChange={(e) => setFilter({ category: e.target.value as FilterCategory })}
        className="px-3 py-1.5 bg-gray-100 rounded-lg text-sm border-0 focus:ring-2 focus:ring-blue-500"
      >
        <option value="all">全部分类</option>
        <option value="work">工作</option>
        <option value="personal">个人</option>
        <option value="study">学习</option>
      </select>

      <div className="w-px h-6 bg-gray-200 mx-1" />

      {/* Sort */}
      <div className="flex items-center gap-2 text-gray-500">
        <ArrowUpDown size={18} />
        <span className="text-sm font-medium">排序</span>
      </div>

      <select
        value={filter.sortBy}
        onChange={(e) => setFilter({ sortBy: e.target.value as 'date' | 'priority' | 'created' })}
        className="px-3 py-1.5 bg-gray-100 rounded-lg text-sm border-0 focus:ring-2 focus:ring-blue-500"
      >
        <option value="date">截止日期</option>
        <option value="priority">优先级</option>
        <option value="created">创建时间</option>
      </select>
    </div>
  );
}
