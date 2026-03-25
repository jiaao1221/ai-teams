/**
 * File Lock Manager Tests - TDD
 *
 * Test-driven development for concurrent access control
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { FileLockManager } from '../../src/lib/gates/file-lock-manager'
import { promises as fs } from 'fs'
import { join } from 'path'

describe('FileLockManager', () => {
  let manager: FileLockManager
  let dbPath: string

  beforeEach(async () => {
    dbPath = `/tmp/test-locks-${Date.now()}.db`
    manager = new FileLockManager(dbPath)
    await manager.initialize()
  })

  afterEach(async () => {
    await manager.close()
    try {
      await fs.unlink(dbPath)
    } catch {
      // Ignore cleanup errors
    }
  })

  describe('Stage 1: Single File Locking', () => {
    it('should acquire lock on unlocked file', async () => {
      // Act
      const result = await manager.acquireLock(
        'src/auth.ts',
        'agent-001',
        'task-001',
        300000
      )

      // Assert
      expect(result.success).toBe(true)
      expect(result.lock).toBeDefined()
      expect(result.lock?.filePath).toBe('src/auth.ts')
      expect(result.lock?.agentId).toBe('agent-001')
      expect(result.lock?.taskId).toBe('task-001')
    })

    it('should fail to acquire lock on already locked file', async () => {
      // Arrange - first agent acquires lock
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)

      // Act - second agent tries to acquire
      const result = await manager.acquireLock(
        'src/auth.ts',
        'agent-002',
        'task-002',
        300000
      )

      // Assert
      expect(result.success).toBe(false)
      expect(result.conflict).toBeDefined()
      expect(result.conflict?.agentId).toBe('agent-001')
    })

    it('should allow same agent to reacquire lock', async () => {
      // Arrange
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)

      // Act - same agent acquires again (should extend/refresh)
      const result = await manager.acquireLock(
        'src/auth.ts',
        'agent-001',
        'task-001',
        600000
      )

      // Assert - should succeed (extend lock)
      expect(result.success).toBe(true)
      expect(result.lock?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 500000)
    })

    it('should release lock successfully', async () => {
      // Arrange
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)

      // Act
      const released = await manager.releaseLock('src/auth.ts', 'agent-001')

      // Assert
      expect(released).toBe(true)

      // Verify lock is released - another agent can now acquire
      const result = await manager.acquireLock(
        'src/auth.ts',
        'agent-002',
        'task-002',
        300000
      )
      expect(result.success).toBe(true)
    })

    it('should return false when releasing non-existent lock', async () => {
      // Act
      const released = await manager.releaseLock('non-existent.ts', 'agent-001')

      // Assert
      expect(released).toBe(false)
    })

    it('should throw when agent tries to release another agent lock', async () => {
      // Arrange
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)

      // Act & Assert
      await expect(
        manager.releaseLock('src/auth.ts', 'agent-002')
      ).rejects.toThrow(/cannot release lock/)
    })

    it('should auto-expire locks after TTL', async () => {
      // Arrange - acquire lock with very short TTL
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 1) // 1ms

      // Wait for expiration
      await new Promise((resolve) => setTimeout(resolve, 10))

      // Act - another agent should be able to acquire
      const result = await manager.acquireLock(
        'src/auth.ts',
        'agent-002',
        'task-002',
        300000
      )

      // Assert
      expect(result.success).toBe(true)
    })
  })

  describe('Stage 2: Batch Locking', () => {
    it('should acquire multiple locks atomically', async () => {
      // Arrange
      const files = ['src/auth.ts', 'src/user.ts', 'src/api.ts']

      // Act
      const result = await manager.batchAcquireLocks(
        files,
        'agent-001',
        'task-001',
        300000
      )

      // Assert
      expect(result.success).toBe(true)
      expect(result.acquired).toHaveLength(3)
      expect(result.acquired).toContain('src/auth.ts')
      expect(result.acquired).toContain('src/user.ts')
      expect(result.acquired).toContain('src/api.ts')
      expect(result.failed).toHaveLength(0)
    })

    it('should fail all if any file is locked', async () => {
      // Arrange - lock one file
      await manager.acquireLock('src/auth.ts', 'agent-002', 'task-002', 300000)

      // Act - try to acquire batch including locked file
      const result = await manager.batchAcquireLocks(
        ['src/auth.ts', 'src/user.ts'],
        'agent-001',
        'task-001',
        300000
      )

      // Assert - all should fail (atomicity)
      expect(result.success).toBe(false)
      expect(result.acquired).toHaveLength(0)
      expect(result.failed).toHaveLength(2)
      expect(result.failed[0].reason).toBe('already_locked')
    })

    it('should roll back acquired locks on partial failure', async () => {
      // Arrange - lock one file
      await manager.acquireLock('src/api.ts', 'agent-002', 'task-002', 300000)

      // Act - try to acquire batch including locked file
      await manager.batchAcquireLocks(
        ['src/auth.ts', 'src/user.ts', 'src/api.ts'],
        'agent-001',
        'task-001',
        300000
      )

      // Assert - first two should be released due to rollback
      const lock1 = await manager.getLock('src/auth.ts')
      const lock2 = await manager.getLock('src/user.ts')
      expect(lock1).toBeNull()
      expect(lock2).toBeNull()
    })

    it('should release multiple locks', async () => {
      // Arrange
      await manager.batchAcquireLocks(
        ['src/auth.ts', 'src/user.ts', 'src/api.ts'],
        'agent-001',
        'task-001',
        300000
      )

      // Act
      const released = await manager.batchReleaseLocks(
        ['src/auth.ts', 'src/user.ts'],
        'agent-001'
      )

      // Assert
      expect(released).toBe(2)

      // Verify remaining locks
      const lock1 = await manager.getLock('src/auth.ts')
      const lock2 = await manager.getLock('src/user.ts')
      const lock3 = await manager.getLock('src/api.ts')
      expect(lock1).toBeNull()
      expect(lock2).toBeNull()
      expect(lock3).toBeDefined()
    })
  })

  describe('Stage 3: Lock Queries', () => {
    it('should get lock by file path', async () => {
      // Arrange
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)

      // Act
      const lock = await manager.getLock('src/auth.ts')

      // Assert
      expect(lock).toBeDefined()
      expect(lock?.agentId).toBe('agent-001')
      expect(lock?.taskId).toBe('task-001')
    })

    it('should return null for unlocked file', async () => {
      // Act
      const lock = await manager.getLock('src/non-existent.ts')

      // Assert
      expect(lock).toBeNull()
    })

    it('should list all locks', async () => {
      // Arrange
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)
      await manager.acquireLock('src/user.ts', 'agent-001', 'task-001', 300000)
      await manager.acquireLock('src/api.ts', 'agent-002', 'task-002', 300000)

      // Act
      const locks = await manager.listLocks()

      // Assert
      expect(locks).toHaveLength(3)
      const agents = locks.map((l) => l.agentId)
      expect(agents).toContain('agent-001')
      expect(agents).toContain('agent-002')
    })

    it('should list locks by agent', async () => {
      // Arrange
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)
      await manager.acquireLock('src/user.ts', 'agent-001', 'task-001', 300000)
      await manager.acquireLock('src/api.ts', 'agent-002', 'task-002', 300000)

      // Act
      const locks = await manager.getLocksByAgent('agent-001')

      // Assert
      expect(locks).toHaveLength(2)
      expect(locks.every((l) => l.agentId === 'agent-001')).toBe(true)
    })

    it('should release all locks by agent', async () => {
      // Arrange
      await manager.acquireLock('src/auth.ts', 'agent-001', 'task-001', 300000)
      await manager.acquireLock('src/user.ts', 'agent-001', 'task-001', 300000)
      await manager.acquireLock('src/api.ts', 'agent-002', 'task-002', 300000)

      // Act
      const released = await manager.releaseAllByAgent('agent-001')

      // Assert
      expect(released).toBe(2)

      const remaining = await manager.listLocks()
      expect(remaining).toHaveLength(1)
      expect(remaining[0].agentId).toBe('agent-002')
    })
  })

  describe('Stage 4: Cleanup', () => {
    it('should prune expired locks', async () => {
      // Arrange - create locks with different TTLs
      await manager.acquireLock('src/expired.ts', 'agent-001', 'task-001', 1) // 1ms
      await manager.acquireLock('src/active.ts', 'agent-001', 'task-002', 300000) // 5min

      // Wait for first lock to expire
      await new Promise((resolve) => setTimeout(resolve, 10))

      // Act
      const pruned = await manager.pruneExpired()

      // Assert
      expect(pruned).toHaveLength(1)
      expect(pruned[0].filePath).toBe('src/expired.ts')

      const remaining = await manager.listLocks()
      expect(remaining).toHaveLength(1)
      expect(remaining[0].filePath).toBe('src/active.ts')
    })

    it('should return empty array when no locks to prune', async () => {
      // Arrange
      await manager.acquireLock('src/active.ts', 'agent-001', 'task-001', 300000)

      // Act
      const pruned = await manager.pruneExpired()

      // Assert
      expect(pruned).toHaveLength(0)
    })
  })

  describe('Stage 5: Concurrent Access', () => {
    it('should handle concurrent lock attempts', async () => {
      // Arrange - acquire lock
      await manager.acquireLock('src/shared.ts', 'agent-001', 'task-001', 300000)

      // Act - multiple agents try to acquire same lock concurrently
      const attempts = await Promise.all([
        manager.acquireLock('src/shared.ts', 'agent-002', 'task-002', 300000),
        manager.acquireLock('src/shared.ts', 'agent-003', 'task-003', 300000),
        manager.acquireLock('src/shared.ts', 'agent-004', 'task-004', 300000),
      ])

      // Assert - all should fail
      expect(attempts.every((a) => !a.success)).toBe(true)

      // Lock should still be held by agent-001
      const lock = await manager.getLock('src/shared.ts')
      expect(lock?.agentId).toBe('agent-001')
    })

    it('should handle concurrent batch acquisitions', async () => {
      // Arrange
      const files = ['src/a.ts', 'src/b.ts', 'src/c.ts']

      // Act - two agents try to acquire overlapping sets
      const [result1, result2] = await Promise.all([
        manager.batchAcquireLocks(files, 'agent-001', 'task-001', 300000),
        manager.batchAcquireLocks(['src/b.ts', 'src/c.ts', 'src/d.ts'], 'agent-002', 'task-002', 300000),
      ])

      // Assert - exactly one should succeed
      const successes = [result1, result2].filter((r) => r.success)
      expect(successes).toHaveLength(1)
    })

    it('should handle concurrent release attempts', async () => {
      // Arrange
      await manager.acquireLock('src/shared.ts', 'agent-001', 'task-001', 300000)

      // Act - release multiple times concurrently
      const releases = await Promise.all([
        manager.releaseLock('src/shared.ts', 'agent-001'),
        manager.releaseLock('src/shared.ts', 'agent-001'),
        manager.releaseLock('src/shared.ts', 'agent-001'),
      ])

      // Assert - first should succeed, others should return false (already released)
      expect(releases.filter((r) => r).length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('Stage 6: Edge Cases', () => {
    it('should handle empty file path', async () => {
      // Act & Assert
      await expect(
        manager.acquireLock('', 'agent-001', 'task-001', 300000)
      ).rejects.toThrow()
    })

    it('should handle special characters in file paths', async () => {
      // Arrange
      const filePath = 'src/file with spaces & special-chars.ts'

      // Act
      const result = await manager.acquireLock(filePath, 'agent-001', 'task-001', 300000)

      // Assert
      expect(result.success).toBe(true)

      const lock = await manager.getLock(filePath)
      expect(lock?.filePath).toBe(filePath)
    })

    it('should handle very long file paths', async () => {
      // Arrange
      const filePath = 'src/' + 'a'.repeat(200) + '.ts'

      // Act
      const result = await manager.acquireLock(filePath, 'agent-001', 'task-001', 300000)

      // Assert
      expect(result.success).toBe(true)

      const lock = await manager.getLock(filePath)
      expect(lock?.filePath).toBe(filePath)
    })

    it('should handle zero TTL', async () => {
      // Act
      const result = await manager.acquireLock(
        'src/file.ts',
        'agent-001',
        'task-001',
        0
      )

      // Assert - should be immediately expired
      expect(result.success).toBe(true)

      await new Promise((resolve) => setTimeout(resolve, 10))

      const lock = await manager.getLock('src/file.ts')
      expect(lock).toBeNull() // Should be expired
    })
  })

  describe('Integration: Agent Workflow', () => {
    it('should handle complete agent lock workflow', async () => {
      // 1. Agent starts task and acquires locks
      const files = ['src/auth.ts', 'src/user.ts', 'src/db.ts']
      const acquireResult = await manager.batchAcquireLocks(
        files,
        'agent-001',
        'task-001',
        300000
      )
      expect(acquireResult.success).toBe(true)

      // 2. Another agent tries to access same files (should fail)
      const blockedResult = await manager.acquireLock(
        'src/auth.ts',
        'agent-002',
        'task-002',
        300000
      )
      expect(blockedResult.success).toBe(false)
      expect(blockedResult.conflict?.agentId).toBe('agent-001')

      // 3. Agent completes work and releases locks
      const released = await manager.batchReleaseLocks(files, 'agent-001')
      expect(released).toBe(3)

      // 4. Other agent can now acquire
      const retryResult = await manager.acquireLock(
        'src/auth.ts',
        'agent-002',
        'task-002',
        300000
      )
      expect(retryResult.success).toBe(true)
    })

    it('should handle agent crash and lock recovery', async () => {
      // Arrange - agent acquires lock then "crashes" (lock not released)
      await manager.acquireLock('src/important.ts', 'agent-001', 'task-001', 50) // 50ms TTL

      // Wait for expiration (simulating crashed agent not releasing)
      await new Promise((resolve) => setTimeout(resolve, 100))

      // Act - another agent should be able to acquire after expiration
      const result = await manager.acquireLock(
        'src/important.ts',
        'agent-002',
        'task-002',
        300000
      )

      // Assert
      expect(result.success).toBe(true)
    })
  })
})
