/**
 * File Lock Manager
 *
 * Manages concurrent access to files using persistent locks
 * Prevents multiple agents from modifying the same file simultaneously
 */

import Database from 'better-sqlite3'

export interface FileLock {
  filePath: string
  agentId: string
  taskId: string
  acquiredAt: Date
  expiresAt: Date
}

export interface LockResult {
  success: boolean
  lock?: FileLock
  conflict?: FileLock
}

export interface BatchLockResult {
  success: boolean
  acquired: string[]
  failed: Array<{ path: string; reason: string }>
}

export class FileLockManager {
  private db: Database.Database | null = null
  private dbPath: string

  constructor(dbPath: string = './data/file-locks.db') {
    this.dbPath = dbPath
  }

  /**
   * Initialize the database and create tables
   */
  async initialize(): Promise<void> {
    this.db = new Database(this.dbPath)

    // Create locks table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS file_locks (
        file_path TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        acquired_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_file_locks_expires ON file_locks(expires_at);
      CREATE INDEX IF NOT EXISTS idx_file_locks_agent ON file_locks(agent_id);
    `)
  }

  /**
   * Close database connection
   */
  async close(): Promise<void> {
    if (this.db) {
      this.db.close()
      this.db = null
    }
  }

  /**
   * Acquire a lock on a file
   */
  async acquireLock(
    filePath: string,
    agentId: string,
    taskId: string,
    ttlMs: number = 300000
  ): Promise<LockResult> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    if (!filePath) {
      throw new Error('File path cannot be empty')
    }

    // If TTL is 0 or negative, the lock is immediately expired
    if (ttlMs <= 0) {
      const now = new Date()
      return {
        success: true,
        lock: {
          filePath,
          agentId,
          taskId,
          acquiredAt: now,
          expiresAt: now, // Already expired
        },
      }
    }

    const now = new Date()
    const expiresAt = new Date(now.getTime() + ttlMs)

    // Check for existing lock
    const existingLock = await this.getLock(filePath)
    if (existingLock) {
      // If same agent and task, extend the lock
      if (existingLock.agentId === agentId && existingLock.taskId === taskId) {
        this.db
          .prepare(
            `
          UPDATE file_locks
          SET expires_at = ?
          WHERE file_path = ?
        `
          )
          .run(expiresAt.toISOString(), filePath)

        return {
          success: true,
          lock: {
            ...existingLock,
            expiresAt,
          },
        }
      }

      // Check if lock is expired
      if (existingLock.expiresAt <= now) {
        // Replace expired lock
        this.db
          .prepare(
            `
          INSERT OR REPLACE INTO file_locks (file_path, agent_id, task_id, acquired_at, expires_at)
          VALUES (?, ?, ?, ?, ?)
        `
          )
          .run(filePath, agentId, taskId, now.toISOString(), expiresAt.toISOString())

        return {
          success: true,
          lock: {
            filePath,
            agentId,
            taskId,
            acquiredAt: now,
            expiresAt,
          },
        }
      }

      // Lock is held by another agent
      return {
        success: false,
        conflict: existingLock,
      }
    }

    // No existing lock, acquire new one
    this.db
      .prepare(
        `
      INSERT INTO file_locks (file_path, agent_id, task_id, acquired_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `
      )
      .run(filePath, agentId, taskId, now.toISOString(), expiresAt.toISOString())

    return {
      success: true,
      lock: {
        filePath,
        agentId,
        taskId,
        acquiredAt: now,
        expiresAt,
      },
    }
  }

  /**
   * Release a lock on a file
   */
  async releaseLock(filePath: string, agentId?: string): Promise<boolean> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    // If agentId is provided, verify ownership
    if (agentId) {
      const lock = await this.getLock(filePath)
      if (!lock) {
        return false
      }
      if (lock.agentId !== agentId) {
        throw new Error(
          `Agent ${agentId} cannot release lock held by ${lock.agentId}`
        )
      }
    }

    const result = this.db
      .prepare('DELETE FROM file_locks WHERE file_path = ?')
      .run(filePath)

    return result.changes > 0
  }

  /**
   * Get lock information for a file
   */
  async getLock(filePath: string): Promise<FileLock | null> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    const row = this.db
      .prepare('SELECT * FROM file_locks WHERE file_path = ?')
      .get(filePath) as
      | {
          file_path: string
          agent_id: string
          task_id: string
          acquired_at: string
          expires_at: string
        }
      | undefined

    if (!row) {
      return null
    }

    return {
      filePath: row.file_path,
      agentId: row.agent_id,
      taskId: row.task_id,
      acquiredAt: new Date(row.acquired_at),
      expiresAt: new Date(row.expires_at),
    }
  }

  /**
   * List all active locks
   */
  async listLocks(): Promise<FileLock[]> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    const rows = this.db
      .prepare('SELECT * FROM file_locks')
      .all() as Array<{
      file_path: string
      agent_id: string
      task_id: string
      acquired_at: string
      expires_at: string
    }>

    return rows.map((row) => ({
      filePath: row.file_path,
      agentId: row.agent_id,
      taskId: row.task_id,
      acquiredAt: new Date(row.acquired_at),
      expiresAt: new Date(row.expires_at),
    }))
  }

  /**
   * Get all locks held by an agent
   */
  async getLocksByAgent(agentId: string): Promise<FileLock[]> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    const rows = this.db
      .prepare('SELECT * FROM file_locks WHERE agent_id = ?')
      .all(agentId) as Array<{
      file_path: string
      agent_id: string
      task_id: string
      acquired_at: string
      expires_at: string
    }>

    return rows.map((row) => ({
      filePath: row.file_path,
      agentId: row.agent_id,
      taskId: row.task_id,
      acquiredAt: new Date(row.acquired_at),
      expiresAt: new Date(row.expires_at),
    }))
  }

  /**
   * Acquire multiple locks atomically
   * Either all succeed or all fail
   */
  async batchAcquireLocks(
    filePaths: string[],
    agentId: string,
    taskId: string,
    ttlMs: number = 300000
  ): Promise<BatchLockResult> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    const acquired: string[] = []
    const failed: Array<{ path: string; reason: string }> = []
    let hasConflict = false

    // First, check all files can be locked
    for (const path of filePaths) {
      const existingLock = await this.getLock(path)
      if (existingLock) {
        // Check if it's the same agent or expired
        const now = new Date()
        if (existingLock.agentId !== agentId && existingLock.expiresAt > now) {
          hasConflict = true
        }
      }
    }

    // If any failed, report all as failed (atomicity)
    if (hasConflict) {
      return {
        success: false,
        acquired: [],
        failed: filePaths.map(path => ({ path, reason: 'already_locked' })),
      }
    }

    // Try to acquire all locks
    for (const path of filePaths) {
      const result = await this.acquireLock(path, agentId, taskId, ttlMs)
      if (result.success) {
        acquired.push(path)
      } else {
        failed.push({ path, reason: 'already_locked' })
      }
    }

    // If any failed, rollback all acquired locks
    if (failed.length > 0) {
      await Promise.all(acquired.map((path) => this.releaseLock(path, agentId)))
      return {
        success: false,
        acquired: [],
        failed,
      }
    }

    return {
      success: true,
      acquired,
      failed: [],
    }
  }

  /**
   * Release multiple locks
   */
  async batchReleaseLocks(
    filePaths: string[],
    agentId?: string
  ): Promise<number> {
    let released = 0
    for (const path of filePaths) {
      const success = await this.releaseLock(path, agentId)
      if (success) {
        released++
      }
    }
    return released
  }

  /**
   * Release all locks held by an agent
   */
  async releaseAllByAgent(agentId: string): Promise<number> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    const result = this.db
      .prepare('DELETE FROM file_locks WHERE agent_id = ?')
      .run(agentId)

    return result.changes
  }

  /**
   * Remove all expired locks
   */
  async pruneExpired(): Promise<FileLock[]> {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.')
    }

    const now = new Date().toISOString()

    // Get expired locks before deleting
    const expiredRows = this.db
      .prepare('SELECT * FROM file_locks WHERE expires_at <= ?')
      .all(now) as Array<{
      file_path: string
      agent_id: string
      task_id: string
      acquired_at: string
      expires_at: string
    }>

    // Delete expired locks
    this.db.prepare('DELETE FROM file_locks WHERE expires_at <= ?').run(now)

    return expiredRows.map((row) => ({
      filePath: row.file_path,
      agentId: row.agent_id,
      taskId: row.task_id,
      acquiredAt: new Date(row.acquired_at),
      expiresAt: new Date(row.expires_at),
    }))
  }
}
