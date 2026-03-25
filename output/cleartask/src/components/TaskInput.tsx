import { useState } from 'react';
import { Plus, Calendar, Flag, Tag } from 'lucide-react';
import type { Priority, Category } from '../types';
import { PRIORITY_LABELS, CATEGORY_LABELS } from '../types';
import { useTaskStore } from '../stores/taskStore';
import { getTodayString } from '../lib/date';

export function TaskInput() {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [category, setCategory] = useState<Category>(null);
  const [dueDate, setDueDate] = useState<string>('');
  const [showOptions, setShowOptions] = useState(false);

  const createTask = useTaskStore((state) => state.createTask);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    await createTask({
      title: title.trim(),
      priority,
      category,
      dueDate: dueDate || null,
      completed: false,
      completedAt: null,
    });

    // Reset form
    setTitle('');
    setPriority('medium');
    setCategory(null);
    setDueDate('');
    setShowOptions(false);
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 p-4 shadow-lg">
      <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
        <div className="flex items-center gap-2">
          <div className="flex-1 relative">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onFocus={() => setShowOptions(true)}
              placeholder="添加新任务..."
              className="w-full px-4 py-3 bg-gray-100 rounded-xl border-0 focus:ring-2 focus:ring-blue-500 focus:outline-none text-base"
            />
          </div>
          <button
            type="submit"
            disabled={!title.trim()}
            className="p-3 bg-blue-500 text-white rounded-xl hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Plus size={24} />
          </button>
        </div>

        {showOptions && (
          <div className="flex items-center gap-3 mt-3 flex-wrap animate-slide-in">
            {/* Priority Selector */}
            <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
              <Flag size={16} className="text-gray-400 ml-2" />
              {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    priority === p
                      ? p === 'high'
                        ? 'bg-red-100 text-red-600'
                        : p === 'medium'
                        ? 'bg-orange-100 text-orange-600'
                        : 'bg-green-100 text-green-600'
                      : 'text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  {PRIORITY_LABELS[p]}
                </button>
              ))}
            </div>

            {/* Category Selector */}
            <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
              <Tag size={16} className="text-gray-400 ml-2" />
              <button
                type="button"
                onClick={() => setCategory(null)}
                className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
                  category === null
                    ? 'bg-gray-300 text-gray-700'
                    : 'text-gray-500 hover:bg-gray-200'
                }`}
              >
                无
              </button>
              {(['work', 'personal', 'study'] as Category[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
                    category === c
                      ? 'bg-blue-100 text-blue-600'
                      : 'text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  {CATEGORY_LABELS[c!]}
                </button>
              ))}
            </div>

            {/* Due Date */}
            <div className="flex items-center gap-2 bg-gray-100 rounded-lg px-3 py-1.5">
              <Calendar size={16} className="text-gray-400" />
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                min={getTodayString()}
                className="bg-transparent text-sm text-gray-700 focus:outline-none"
              />
              {dueDate && (
                <button
                  type="button"
                  onClick={() => setDueDate('')}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
