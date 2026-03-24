import { useEffect } from 'react';
import { Header } from './components/Header';
import { FilterBar } from './components/FilterBar';
import { TaskList } from './components/TaskList';
import { TaskInput } from './components/TaskInput';
import { Toast } from './components/Toast';
import { useTaskStore } from './stores/taskStore';
import { initDB } from './lib/db';

function App() {
  const loadTasks = useTaskStore((state) => state.loadTasks);
  const isLoading = useTaskStore((state) => state.isLoading);

  useEffect(() => {
    // Initialize IndexedDB and load tasks
    initDB().then(() => {
      loadTasks();
    });
  }, [loadTasks]);

  return (
    <div className="min-h-screen bg-[#F5F5F7]">
      <Header />

      <main className="max-w-3xl mx-auto px-4 py-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            <FilterBar />
            <div className="mt-6">
              <TaskList />
            </div>
          </>
        )}
      </main>

      <TaskInput />
      <Toast />
    </div>
  );
}

export default App;
