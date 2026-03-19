import Database from "better-sqlite3";
import { drizzle, BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "fs";
import path from "path";
import * as schema from "./schema";

export type DB = BetterSQLite3Database<typeof schema>;

let _db: DB | null = null;

export function createDb(url: string): DB {
  const dir = path.dirname(url);
  if (dir && dir !== "." && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const sqlite = new Database(url);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

export function getDb(): DB {
  if (!_db) {
    const url = process.env.DATABASE_URL || "./data/ai-teams.db";
    _db = createDb(url);
    // Auto-run migrations on first connection
    try {
      const migrationsPath = path.join(process.cwd(), "drizzle");
      migrate(_db, { migrationsFolder: migrationsPath });
    } catch {}
  }
  return _db;
}
