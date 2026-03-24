import { useEffect } from 'react';
import { Undo } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTaskStore } from '../stores/taskStore';

export function Toast() {
  const lastDeleted = useTaskStore((state) => state.lastDeleted);
  const undoDelete = useTaskStore((state) => state.undoDelete);
  const clearLastDeleted = useTaskStore((state) => state.clearLastDeleted);

  useEffect(() => {
    if (lastDeleted) {
      const timer = setTimeout(() => {
        clearLastDeleted();
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [lastDeleted, clearLastDeleted]);

  return (
    <AnimatePresence>
      {lastDeleted && (
        <motion.div
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 50 }}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50"
        >
          <div className="flex items-center gap-4 px-6 py-3 bg-gray-900 text-white rounded-full shadow-lg">
            <span className="text-sm">任务已删除</span>
            <button
              onClick={undoDelete}
              className="flex items-center gap-1 px-3 py-1 bg-white/20 hover:bg-white/30 rounded-full text-sm transition-colors"
            >
              <Undo size={16} />
              撤销
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
