import { useState } from 'react';
import { Check, Trash2, Calendar, Flag, Tag, Edit2 } from 'lucide-react';
import { motion } from 'framer-motion';
import type { Task, Priority, Category } from '../types';
import { PRIORITY_LABELS, CATEGORY_LABELS } from '../types';
import { useTaskStore } from '../stores/taskStore';
import { getRelativeDateLabel } from '../lib/date';

interface TaskItemProps {
  task: Task;
}

export function TaskItem({ task }: TaskItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editPriority, setEditPriority] = useState<Priority>(task.priority);
  const [editCategory, setEditCategory] = useState<Category>(task.category);
  const [editDueDate, setEditDueDate] = useState(task.dueDate || '');

  const toggleComplete = useTaskStore((state) => state.toggleComplete);
  const editTask = useTaskStore((state) => state.editTask);
  const removeTask = useTaskStore((state) => state.removeTask);

  const handleSave = async () => {
    if (!editTitle.trim()) return;

    await editTask(task.id, {
      title: editTitle.trim(),
      priority: editPriority,
      category: editCategory,
      dueDate: editDueDate || null,
    });
    setIsEditing(false);
  };

  const getPriorityColor = (p: Priority) => {
    switch (p) {
      case 'high':
        return 'text-red-500';
      case 'medium':
        return 'text-orange-500';
      case 'low':
        return 'text-green-500';
    }
  };

  const getPriorityBg = (p: Priority) => {
    switch (p) {
      case 'high':
        return 'bg-red-50 border-red-200';
      case 'medium':
        return 'bg-orange-50 border-orange-200';
      case 'low':
        return 'bg-green-50 border-green-200';
    }
  };

  if (isEditing) {
    return (
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={`p-4 rounded-xl border-2 ${getPriorityBg(editPriority)}`}
      >
        <input
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="w-full px-3 py-2 bg-white rounded-lg border border-gray-200 focus:ring-2 focus:ring-blue-500 focus:outline-none mb-3"
          autoFocus
        />

        <div className="flex flex-wrap items-center gap-2 mb-3">
          {/* Priority */}
          <div className="flex items-center gap-1">
            {(['high', 'medium', 'low'] as Priority[]).map((p) => (
              <button
                key={p}
                onClick={() => setEditPriority(p)}
                className={`px-2 py-1 rounded text-xs font-medium ${
                  editPriority === p
                    ? p === 'high'
                      ? 'bg-red-100 text-red-600'
                      : p === 'medium'
                      ? 'bg-orange-100 text-orange-600'
                      : 'bg-green-100 text-green-600'
                    : 'bg-white text-gray-500'
                }`}
              >
                {PRIORITY_LABELS[p]}
              </button>
            ))}
          </div>

          {/* Category */}
          <select
            value={editCategory || ''}
            onChange={(e) => setEditCategory((e.target.value as Category) || null)}
            className="px-2 py-1 rounded text-xs bg-white border border-gray-200"
          >
            <option value="">无分类</option>
            {(['work', 'personal', 'study'] as NonNullable<Category>[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>

          {/* Due Date */}
          <input
            type="date"
            value={editDueDate}
            onChange={(e) => setEditDueDate(e.target.value)}
            className="px-2 py-1 rounded text-xs bg-white border border-gray-200"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={() => setIsEditing(false)}
            className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            className="px-3 py-1.5 text-sm bg-blue-500 text-white rounded-lg hover:bg-blue-600"
          >
            保存
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`group flex items-start gap-3 p-4 bg-white rounded-xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow ${
        task.completed ? 'opacity-60' : ''
      }`}
    >
      {/* Checkbox */}
      <button
        onClick={() => toggleComplete(task.id)}
        className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
          task.completed
            ? 'bg-green-500 border-green-500'
            : 'border-gray-300 hover:border-green-400'
        }`}
      >
        {task.completed && (
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            className="animate-checkmark"
          >
            <Check size={14} className="text-white" />
          </motion.div>
        )}
      </button>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p
            className={`text-base ${
              task.completed ? 'line-through text-gray-400' : 'text-gray-900'
            }`}
          >
            {task.title}
          </p>
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => setIsEditing(true)}
              className="p-1.5 text-gray-400 hover:text-blue-500 hover:bg-blue-50 rounded-lg"
            >
              <Edit2 size={16} />
            </button>
            <button
              onClick={() => removeTask(task.id)}
              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>

        {/* Meta */}
        <div className="flex items-center gap-3 mt-1.5 flex-wrap">
          <span className={`flex items-center gap-1 text-xs font-medium ${getPriorityColor(task.priority)}`}>
            <Flag size={12} />
            {PRIORITY_LABELS[task.priority]}
          </span>

          {task.category && (
            <span className="flex items-center gap-1 text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
              <Tag size={12} />
              {CATEGORY_LABELS[task.category]}
            </span>
          )}

          {task.dueDate && (
            <span className="flex items-center gap-1 text-xs text-gray-500">
              <Calendar size={12} />
              {getRelativeDateLabel(task.dueDate)}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}
