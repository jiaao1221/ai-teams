import { createDb, DB } from "@/lib/db";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

export function createTestDb(): DB {
  const db = createDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  return db;
}
