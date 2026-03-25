import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTaskStore, groupTasks, filterTasks, sortTasks } from '../stores/taskStore';
import { TaskItem } from './TaskItem';

export function TaskList() {
  const tasks = useTaskStore((state) => state.tasks);
  const filter = useTaskStore((state) => state.filter);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set(['completed']));

  const filteredTasks = filterTasks(tasks, filter);
  const sortedTasks = sortTasks(filteredTasks, filter.sortBy);
  const groups = groupTasks(sortedTasks);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  if (tasks.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <p className="text-lg mb-2">📝</p>
        <p>还没有任务</p>
        <p className="text-sm mt-1">在下方添加你的第一个任务</p>
      </div>
    );
  }

  if (filteredTasks.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <p className="text-lg mb-2">🔍</p>
        <p>没有符合条件的任务</p>
        <p className="text-sm mt-1">尝试调整筛选条件</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-32">
      <AnimatePresence>
        {groups.map((group) => (
          <motion.div
            key={group.key}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="space-y-2"
          >
            {/* Group Header */}
            <button
              onClick={() => toggleGroup(group.key)}
              className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors w-full"
            >
              {collapsedGroups.has(group.key) ? (
                <ChevronRight size={18} />
              ) : (
                <ChevronDown size={18} />
              )}
              <span>{group.label}</span>
              <span className="text-xs text-gray-400">({group.tasks.length})</span>
            </button>

            {/* Group Tasks */}
            {!collapsedGroups.has(group.key) && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="space-y-2"
              >
                {group.tasks.map((task) => (
                  <TaskItem key={task.id} task={task} />
                ))}
              </motion.div>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
