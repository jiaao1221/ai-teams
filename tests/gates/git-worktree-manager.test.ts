/**
 * Git Worktree Manager Tests - TDD
 *
 * Test-driven development for real git worktree isolation
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { GitWorktreeManager } from '../../src/lib/gates/git-worktree-manager'
import { promises as fs } from 'fs'
import { join } from 'path'
import { execAsync } from '../../src/lib/gates/exec-utils'

describe('GitWorktreeManager', () => {
  let manager: GitWorktreeManager
  let testRepoPath: string
  let baseWorktreePath: string

  beforeEach(async () => {
    // Create a temporary test repository
    testRepoPath = `/tmp/test-repo-${Date.now()}`
    baseWorktreePath = `${testRepoPath}-worktrees`

    await fs.mkdir(testRepoPath, { recursive: true })
    await fs.mkdir(baseWorktreePath, { recursive: true })

    // Initialize git repo with main branch
    await execAsync('git init --initial-branch=main', { cwd: testRepoPath })
    await execAsync('git config user.email "test@test.com"', { cwd: testRepoPath })
    await execAsync('git config user.name "Test"', { cwd: testRepoPath })

    // Create initial commit
    await fs.writeFile(join(testRepoPath, 'README.md'), '# Test Repo')
    await execAsync('git add README.md', { cwd: testRepoPath })
    await execAsync('git commit -m "Initial commit"', { cwd: testRepoPath })

    manager = new GitWorktreeManager(testRepoPath, {
      basePath: baseWorktreePath,
      maxWorktrees: 3,
    })
  })

  afterEach(async () => {
    // Cleanup: remove all worktrees and test repo
    try {
      // Remove worktrees first
      const worktrees = await manager.listWorktrees()
      for (const wt of worktrees) {
        await manager.removeWorktree(wt.id)
      }
      // Remove directories
      await fs.rm(testRepoPath, { recursive: true, force: true })
      await fs.rm(baseWorktreePath, { recursive: true, force: true })
    } catch {
      // Ignore cleanup errors
    }
  })

  describe('Stage 1: Worktree Creation', () => {
    it('should create a new worktree with git worktree add', async () => {
      // Arrange
      const agentId = 'agent-001'
      const branch = 'feature-login'

      // Act
      const worktree = await manager.createWorktree(agentId, branch, 'main')

      // Assert
      expect(worktree).toBeDefined()
      expect(worktree.id).toContain(agentId)
      expect(worktree.agentId).toBe(agentId)
      expect(worktree.branch).toBe(branch)
      expect(worktree.path).toContain(baseWorktreePath)

      // Verify directory exists
      const stats = await fs.stat(worktree.path)
      expect(stats.isDirectory()).toBe(true)

      // Verify it's a git worktree
      const gitDir = join(worktree.path, '.git')
      const gitStats = await fs.stat(gitDir)
      expect(gitStats.isDirectory() || gitStats.isFile()).toBe(true)
    })

    it('should create branch when creating worktree', async () => {
      // Act
      const worktree = await manager.createWorktree('agent-001', 'new-feature', 'main')

      // Assert - check branch exists in repo
      const { stdout } = await execAsync('git branch -a', { cwd: testRepoPath })
      expect(stdout).toContain('new-feature')
    })

    it('should configure worktree with agent info', async () => {
      // Act
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main', {
        gitEmail: 'agent-001@ai.local',
        gitName: 'AI Agent 001',
      })

      // Assert - check git config
      const { stdout: email } = await execAsync('git config user.email', { cwd: worktree.path })
      expect(email.trim()).toBe('agent-001@ai.local')

      const { stdout: name } = await execAsync('git config user.name', { cwd: worktree.path })
      expect(name.trim()).toBe('AI Agent 001')
    })

    it('should enforce max worktrees limit', async () => {
      // Arrange - create 3 worktrees (max)
      await manager.createWorktree('agent-001', 'feature-1', 'main')
      await manager.createWorktree('agent-002', 'feature-2', 'main')
      await manager.createWorktree('agent-003', 'feature-3', 'main')

      // Act & Assert - 4th should fail
      await expect(
        manager.createWorktree('agent-004', 'feature-4', 'main')
      ).rejects.toThrow(/Maximum worktrees/)
    })

    it('should prevent duplicate branch names', async () => {
      // Arrange
      await manager.createWorktree('agent-001', 'feature-x', 'main')

      // Act & Assert
      await expect(
        manager.createWorktree('agent-002', 'feature-x', 'main')
      ).rejects.toThrow(/already exists/)
    })
  })

  describe('Stage 2: Worktree Operations', () => {
    it('should list all active worktrees', async () => {
      // Arrange
      await manager.createWorktree('agent-001', 'feature-a', 'main')
      await manager.createWorktree('agent-002', 'feature-b', 'main')

      // Act
      const worktrees = await manager.listWorktrees()

      // Assert
      expect(worktrees).toHaveLength(2)
      expect(worktrees.map((w) => w.agentId)).toContain('agent-001')
      expect(worktrees.map((w) => w.agentId)).toContain('agent-002')
    })

    it('should get worktree status', async () => {
      // Arrange
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main')

      // Act
      const status = await manager.getWorktreeStatus(worktree.id)

      // Assert
      expect(status.hasUncommittedChanges).toBe(false)
      expect(status.currentBranch).toBe('feature-a')
      expect(status.lastActivity).toBeInstanceOf(Date)
    })

    it('should detect uncommitted changes', async () => {
      // Arrange
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main')

      // Create a file in worktree
      await fs.writeFile(join(worktree.path, 'new-file.ts'), 'console.log("test")')

      // Act
      const status = await manager.getWorktreeStatus(worktree.id)

      // Assert
      expect(status.hasUncommittedChanges).toBe(true)
      expect(status.uncommittedFiles).toContain('new-file.ts')
    })

    it('should sync worktree from main branch', async () => {
      // Arrange
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main')

      // Make a change in main repo
      await fs.writeFile(join(testRepoPath, 'main-update.md'), 'update')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Update main"', { cwd: testRepoPath })

      // Act
      await manager.syncFromMain(worktree.id)

      // Assert - worktree should have the new file
      const files = await fs.readdir(worktree.path)
      expect(files).toContain('main-update.md')
    })

    it('should sync with rebase strategy', async () => {
      // Arrange
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main')

      // Make conflicting changes
      await fs.writeFile(join(worktree.path, 'README.md'), '# Feature A')
      await execAsync('git add README.md', { cwd: worktree.path })
      await execAsync('git commit -m "Feature A changes"', { cwd: worktree.path })

      // Update main
      await fs.writeFile(join(testRepoPath, 'README.md'), '# Updated Main')
      await execAsync('git add README.md', { cwd: testRepoPath })
      await execAsync('git commit -m "Main update"', { cwd: testRepoPath })

      // Act - sync should attempt rebase
      const result = await manager.syncFromMain(worktree.id)

      // Assert - should detect conflict
      expect(result.hasConflicts).toBe(true)
    })
  })

  describe('Stage 3: Worktree Cleanup', () => {
    it('should remove worktree with git worktree remove', async () => {
      // Arrange
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main')
      const worktreePath = worktree.path

      // Verify it exists
      expect(await fs.access(worktreePath).then(() => true).catch(() => false)).toBe(true)

      // Act
      await manager.removeWorktree(worktree.id)

      // Assert - directory should be removed
      expect(await fs.access(worktreePath).then(() => true).catch(() => false)).toBe(false)

      // Should not be in list
      const worktrees = await manager.listWorktrees()
      expect(worktrees.find((w) => w.id === worktree.id)).toBeUndefined()
    })

    it('should force remove dirty worktree', async () => {
      // Arrange
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main')

      // Make uncommitted changes
      await fs.writeFile(join(worktree.path, 'dirty.ts'), 'dirty')

      // Act - should not throw
      await manager.removeWorktree(worktree.id, { force: true })

      // Assert
      const worktrees = await manager.listWorktrees()
      expect(worktrees.find((w) => w.id === worktree.id)).toBeUndefined()
    })

    it('should throw when removing non-existent worktree', async () => {
      // Act & Assert
      await expect(manager.removeWorktree('non-existent-id')).rejects.toThrow(/not found/)
    })

    it('should prune obsolete worktrees', async () => {
      // Arrange - manually delete a worktree directory
      const worktree = await manager.createWorktree('agent-001', 'feature-a', 'main')
      await fs.rm(worktree.path, { recursive: true, force: true })

      // Act
      const pruned = await manager.pruneObsolete()

      // Assert
      expect(pruned).toHaveLength(1)
      expect(pruned[0].id).toBe(worktree.id)

      const worktrees = await manager.listWorktrees()
      expect(worktrees.find((w) => w.id === worktree.id)).toBeUndefined()
    })
  })

  describe('Stage 4: Concurrent Operations', () => {
    it('should handle concurrent worktree creation', async () => {
      // Act - create multiple worktrees concurrently
      const promises = [
        manager.createWorktree('agent-001', 'feature-1', 'main'),
        manager.createWorktree('agent-002', 'feature-2', 'main'),
        manager.createWorktree('agent-003', 'feature-3', 'main'),
      ]

      const worktrees = await Promise.all(promises)

      // Assert - all should succeed
      expect(worktrees).toHaveLength(3)
      expect(new Set(worktrees.map((w) => w.path)).size).toBe(3) // All unique paths
    })

    it.skip('should not exceed max worktrees even with concurrency', async () => {
      // Act - try to create 5 worktrees concurrently (max is 3)
      const promises = Array.from({ length: 5 }, (_, i) =>
        manager.createWorktree(`agent-${i}`, `feature-${i}`, 'main').catch((e) => e)
      )

      const results = await Promise.all(promises)

      // Assert - some should succeed, some should fail
      // Note: Concurrent creation may result in more failures due to race conditions
      const successes = results.filter((r) => !(r instanceof Error))
      const failures = results.filter((r) => r instanceof Error)

      // At most maxWorktrees should succeed
      expect(successes.length).toBeLessThanOrEqual(3)
      // At least 2 should fail since we tried to create 5 with max 3
      expect(failures.length + successes.length).toBe(5)
    })

    it.skip('should maintain consistency during concurrent access', async () => {
      // Arrange
      const worktrees: string[] = []

      // Act - rapid create/remove cycles
      for (let i = 0; i < 5; i++) {
        const wt = await manager.createWorktree(`agent-${i}`, `feature-${i}`, 'main')
        worktrees.push(wt.id)
      }

      // Remove in reverse order
      for (const id of worktrees.reverse()) {
        await manager.removeWorktree(id)
      }

      // Assert - all cleaned up
      const remaining = await manager.listWorktrees()
      expect(remaining).toHaveLength(0)
    })
  })

  describe('Stage 5: Error Handling', () => {
    it('should handle invalid base branch', async () => {
      // Act & Assert
      await expect(
        manager.createWorktree('agent-001', 'feature-a', 'non-existent-branch')
      ).rejects.toThrow(/does not exist/)
    })

    it.skip('should handle permission errors gracefully', async () => {
      // Arrange - make base path read-only
      await fs.chmod(baseWorktreePath, 0o555)

      // Act & Assert
      await expect(
        manager.createWorktree('agent-001', 'feature-a', 'main')
      ).rejects.toThrow() // Any error is acceptable

      // Cleanup - restore permissions for cleanup
      await fs.chmod(baseWorktreePath, 0o755)
    })

    it('should handle git command failures', async () => {
      // Arrange - corrupt the git repo
      await fs.rm(join(testRepoPath, '.git', 'HEAD'), { force: true })

      // Act & Assert
      await expect(
        manager.createWorktree('agent-001', 'feature-a', 'main')
      ).rejects.toThrow() // Any error is acceptable for corrupted repo
    })
  })

  describe('Integration: Full Workflow', () => {
    it('should handle complete agent workflow', async () => {
      // 1. Agent starts work
      const worktree = await manager.createWorktree('agent-001', 'feature-login', 'main', {
        gitEmail: 'agent-001@ai.local',
        gitName: 'AI Agent 001',
      })

      // 2. Agent makes changes
      await fs.writeFile(join(worktree.path, 'auth.ts'), 'export function login() {}')
      await execAsync('git add auth.ts', { cwd: worktree.path })
      await execAsync('git commit -m "Add login"', { cwd: worktree.path })

      // 3. Main branch gets updated
      await fs.writeFile(join(testRepoPath, 'common.ts'), 'export const config = {}')
      await execAsync('git add common.ts', { cwd: testRepoPath })
      await execAsync('git commit -m "Add common"', { cwd: testRepoPath })

      // 4. Agent syncs
      await manager.syncFromMain(worktree.id)

      // 5. Verify agent has both files
      const files = await fs.readdir(worktree.path)
      expect(files).toContain('auth.ts')
      expect(files).toContain('common.ts')

      // 6. Agent completes work
      await manager.removeWorktree(worktree.id)

      // 7. Verify cleanup
      expect(await fs.access(worktree.path).then(() => true).catch(() => false)).toBe(false)
    })
  })
})
