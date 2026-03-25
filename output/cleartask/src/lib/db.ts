import { openDB, type IDBPDatabase } from 'idb';
import type { Task } from '../types';

const DB_NAME = 'cleartask-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

export async function initDB(): Promise<IDBPDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = openDB(DB_NAME, DB_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('tasks')) {
        const store = database.createObjectStore('tasks', { keyPath: 'id' });
        store.createIndex('by-completed', 'completed');
        store.createIndex('by-due-date', 'dueDate');
        store.createIndex('by-priority', 'priority');
        store.createIndex('by-category', 'category');
      }
    },
  });

  return dbPromise;
}

export async function getAllTasks(): Promise<Task[]> {
  const database = await initDB();
  return database.getAll('tasks');
}

export async function addTask(task: Task): Promise<void> {
  const database = await initDB();
  await database.add('tasks', task);
}

export async function updateTask(task: Task): Promise<void> {
  const database = await initDB();
  await database.put('tasks', task);
}

export async function deleteTask(id: string): Promise<void> {
  const database = await initDB();
  await database.delete('tasks', id);
}

export async function getTaskById(id: string): Promise<Task | undefined> {
  const database = await initDB();
  return database.get('tasks', id);
}
