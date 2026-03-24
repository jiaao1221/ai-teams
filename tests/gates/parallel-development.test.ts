/**
 * Parallel Development & Conflict Resolution Tests - TDD
 *
 * Test-driven development for multi-agent parallel development
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  WorktreeManager,
  ConflictResolver,
  ParallelTask,
  Worktree,
} from '../../src/lib/gates/parallel-development'

describe('Parallel Development & Conflict Resolution', () => {
  describe('Stage 1: Worktree Management', () => {
    it('should create isolated worktree for agent', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      const agentId = 'agent-001'
      const branch = 'feature-login'

      // Act
      const worktree = await manager.createWorktree(agentId, branch)

      // Assert
      expect(worktree.agentId).toBe(agentId)
      expect(worktree.branch).toBe(branch)
      expect(worktree.path).toContain(agentId)
      expect(worktree.isClean).toBe(true)
    })

    it('should list all active worktrees', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      await manager.createWorktree('agent-001', 'feature-a')
      await manager.createWorktree('agent-002', 'feature-b')

      // Act
      const worktrees = manager.getActiveWorktrees()

      // Assert
      expect(worktrees).toHaveLength(2)
      expect(worktrees.map((w) => w.agentId)).toContain('agent-001')
      expect(worktrees.map((w) => w.agentId)).toContain('agent-002')
    })

    it('should clean up worktree after task completion', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      const worktree = await manager.createWorktree('agent-001', 'feature-a')

      // Act
      await manager.removeWorktree(worktree.id)

      // Assert
      const worktrees = manager.getActiveWorktrees()
      expect(worktrees).toHaveLength(0)
    })

    it('should prevent worktree limit exceed', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo', { maxWorktrees: 2 })
      await manager.createWorktree('agent-001', 'feature-a')
      await manager.createWorktree('agent-002', 'feature-b')

      // Act & Assert
      await expect(
        manager.createWorktree('agent-003', 'feature-c')
      ).rejects.toThrow(/Maximum worktrees.*exceeded/)
    })

    it('should check worktree status', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      const worktree = await manager.createWorktree('agent-001', 'feature-a')

      // Act
      const status = await manager.getWorktreeStatus(worktree.id)

      // Assert
      expect(status.hasUncommittedChanges).toBe(false)
      expect(status.lastActivity).toBeDefined()
    })
  })

  describe('Stage 2: Parallel Task Execution', () => {
    it('should assign tasks to available worktrees', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      const tasks: ParallelTask[] = [
        { id: 'task-1', agentId: 'agent-001', files: ['src/auth.ts'], type: 'feature' },
        { id: 'task-2', agentId: 'agent-002', files: ['src/user.ts'], type: 'feature' },
      ]

      // Act
      const assignments = await manager.assignTasks(tasks)

      // Assert
      expect(assignments).toHaveLength(2)
      expect(assignments[0].worktreeId).toBeDefined()
      expect(assignments[1].worktreeId).toBeDefined()
    })

    it('should queue tasks when no worktree available', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo', { maxWorktrees: 1 })
      await manager.createWorktree('agent-001', 'feature-a')

      const tasks: ParallelTask[] = [
        { id: 'task-1', agentId: 'agent-001', files: ['src/a.ts'], type: 'feature' },
        { id: 'task-2', agentId: 'agent-002', files: ['src/b.ts'], type: 'feature' },
      ]

      // Act
      const assignments = await manager.assignTasks(tasks)

      // Assert
      expect(assignments.filter((a) => a.assigned)).toHaveLength(1)
      expect(assignments.filter((a) => a.queued)).toHaveLength(1)
    })

    it('should track task progress in worktree', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      const worktree = await manager.createWorktree('agent-001', 'feature-a')
      const task: ParallelTask = {
        id: 'task-1',
        agentId: 'agent-001',
        files: ['src/auth.ts'],
        type: 'feature',
      }

      // Act
      await manager.startTask(worktree.id, task)
      const progress = await manager.getTaskProgress(worktree.id)

      // Assert
      expect(progress.taskId).toBe('task-1')
      expect(progress.status).toBe('running')
    })
  })

  describe('Stage 3: Conflict Detection', () => {
    it('should detect file-level conflicts', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const changes = [
        { agentId: 'agent-001', files: ['src/auth.ts', 'src/utils.ts'] },
        { agentId: 'agent-002', files: ['src/auth.ts', 'src/api.ts'] },
      ]

      // Act
      const conflicts = resolver.detectConflicts(changes)

      // Assert
      expect(conflicts).toHaveLength(1)
      expect(conflicts[0].file).toBe('src/auth.ts')
      expect(conflicts[0].agents).toEqual(['agent-001', 'agent-002'])
    })

    it('should not flag non-overlapping changes as conflicts', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const changes = [
        { agentId: 'agent-001', files: ['src/auth.ts'] },
        { agentId: 'agent-002', files: ['src/user.ts'] },
      ]

      // Act
      const conflicts = resolver.detectConflicts(changes)

      // Assert
      expect(conflicts).toHaveLength(0)
    })

    it('should detect dependency conflicts', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const changes = [
        { agentId: 'agent-001', files: ['src/auth.ts'], dependencies: ['src/utils.ts'] },
        { agentId: 'agent-002', files: ['src/utils.ts'], dependencies: [] },
      ]

      // Act
      const conflicts = resolver.detectDependencyConflicts(changes)

      // Assert
      expect(conflicts).toHaveLength(1)
      expect(conflicts[0].type).toBe('dependency')
    })

    it('should assess conflict complexity', async () => {
      // Arrange
      const resolver = new ConflictResolver()

      // Act
      const simpleComplexity = resolver.assessComplexity({
        file: 'src/config.ts',
        linesChanged: { agentA: [10, 11], agentB: [20, 21] },
      })

      const complexComplexity = resolver.assessComplexity({
        file: 'src/core.ts',
        linesChanged: { agentA: [10, 20], agentB: [15, 25] },
      })

      // Assert
      expect(simpleComplexity).toBe('simple')
      expect(complexComplexity).toBe('complex')
    })
  })

  describe('Stage 4: Auto-Merge Strategy', () => {
    it('should auto-merge non-overlapping changes', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const worktrees: Worktree[] = [
        { id: 'wt-1', agentId: 'agent-001', path: '/tmp/wt1', branch: 'feature-a', changes: ['src/a.ts'] },
        { id: 'wt-2', agentId: 'agent-002', path: '/tmp/wt2', branch: 'feature-b', changes: ['src/b.ts'] },
      ]

      // Act
      const result = await resolver.attemptAutoMerge(worktrees)

      // Assert
      expect(result.success).toBe(true)
      expect(result.mergedFiles).toEqual(['src/a.ts', 'src/b.ts'])
      expect(result.strategy).toBe('fast-forward')
    })

    it('should use three-way merge for simple conflicts', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const worktrees: Worktree[] = [
        {
          id: 'wt-1',
          agentId: 'agent-001',
          path: '/tmp/wt1',
          branch: 'feature-a',
          changes: ['src/config.ts'],
        },
        {
          id: 'wt-2',
          agentId: 'agent-002',
          path: '/tmp/wt2',
          branch: 'feature-b',
          changes: ['src/config.ts'],
        },
      ]

      // Mock simple conflict resolution
      resolver.tryThreeWayMerge = vi.fn().mockResolvedValue({
        success: true,
        mergedContent: 'merged config',
      })

      // Act
      const result = await resolver.attemptAutoMerge(worktrees)

      // Assert
      expect(result.success).toBe(true)
      expect(result.strategy).toBe('three-way')
    })

    it('should fail auto-merge for complex conflicts', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const worktrees: Worktree[] = [
        {
          id: 'wt-1',
          agentId: 'agent-001',
          path: '/tmp/wt1',
          branch: 'feature-a',
          changes: ['src/core.ts'],
        },
        {
          id: 'wt-2',
          agentId: 'agent-002',
          path: '/tmp/wt2',
          branch: 'feature-b',
          changes: ['src/core.ts'],
        },
      ]

      // Mock complex conflict that cannot be auto-merged
      resolver.tryThreeWayMerge = vi.fn().mockResolvedValue({
        success: false,
        conflicts: ['line 10-20: incompatible logic'],
      })

      // Act
      const result = await resolver.attemptAutoMerge(worktrees)

      // Assert
      expect(result.success).toBe(false)
      expect(result.requiresManualResolution).toBe(true)
    })
  })

  describe('Stage 5: Manual Escalation', () => {
    it('should escalate complex conflicts to human', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const conflict = {
        file: 'src/architecture.ts',
        agents: ['agent-001', 'agent-002'],
        complexity: 'complex',
        description: 'Conflicting architectural changes',
      }

      // Act
      const escalation = await resolver.escalateToHuman(conflict)

      // Assert
      expect(escalation.assignedTo).toBe('senior-developer')
      expect(escalation.priority).toBe('high')
      expect(escalation.context).toContain('agent-001')
      expect(escalation.context).toContain('agent-002')
    })

    it('should provide conflict context for resolution', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const worktrees: Worktree[] = [
        { id: 'wt-1', agentId: 'agent-001', path: '/tmp/wt1', branch: 'feature-a', changes: [] },
        { id: 'wt-2', agentId: 'agent-002', path: '/tmp/wt2', branch: 'feature-b', changes: [] },
      ]

      // Act
      const context = await resolver.generateConflictContext(worktrees, 'src/core.ts')

      // Assert
      expect(context.file).toBe('src/core.ts')
      expect(context.agentAChanges).toBeDefined()
      expect(context.agentBChanges).toBeDefined()
      expect(context.commonBase).toBeDefined()
    })

    it('should notify original agents of conflict', async () => {
      // Arrange
      const resolver = new ConflictResolver()
      const conflict = {
        file: 'src/shared.ts',
        agents: ['agent-001', 'agent-002'],
      }
      const notifyMock = vi.fn()

      // Act
      await resolver.notifyAgents(conflict, notifyMock)

      // Assert
      expect(notifyMock).toHaveBeenCalledTimes(2)
      expect(notifyMock).toHaveBeenCalledWith('agent-001', expect.any(String))
      expect(notifyMock).toHaveBeenCalledWith('agent-002', expect.any(String))
    })
  })

  describe('Integration: Full Parallel Development Flow', () => {
    it('should handle complete parallel development cycle', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      const resolver = new ConflictResolver()

      const tasks: ParallelTask[] = [
        { id: 'task-1', agentId: 'agent-001', files: ['src/auth.ts'], type: 'feature' },
        { id: 'task-2', agentId: 'agent-002', files: ['src/user.ts'], type: 'feature' },
      ]

      // Act - Full flow
      // 1. Create worktrees
      const worktree1 = await manager.createWorktree('agent-001', 'feature-auth')
      const worktree2 = await manager.createWorktree('agent-002', 'feature-user')

      // 2. Assign tasks
      await manager.startTask(worktree1.id, tasks[0])
      await manager.startTask(worktree2.id, tasks[1])

      // 3. Complete tasks
      await manager.completeTask(worktree1.id, ['src/auth.ts'])
      await manager.completeTask(worktree2.id, ['src/user.ts'])

      // 4. Detect conflicts
      const changes = [
        { agentId: 'agent-001', files: ['src/auth.ts'] },
        { agentId: 'agent-002', files: ['src/user.ts'] },
      ]
      const conflicts = resolver.detectConflicts(changes)

      // 5. Merge if no conflicts
      let mergeResult
      if (conflicts.length === 0) {
        mergeResult = await resolver.attemptAutoMerge([worktree1, worktree2])
      }

      // Assert
      expect(conflicts).toHaveLength(0)
      expect(mergeResult?.success).toBe(true)

      // Cleanup
      await manager.removeWorktree(worktree1.id)
      await manager.removeWorktree(worktree2.id)
    })

    it('should handle conflict resolution workflow', async () => {
      // Arrange
      const manager = new WorktreeManager('/tmp/repo')
      const resolver = new ConflictResolver()

      // Act - Create conflicting changes
      const worktree1 = await manager.createWorktree('agent-001', 'feature-a')
      const worktree2 = await manager.createWorktree('agent-002', 'feature-b')

      await manager.completeTask(worktree1.id, ['src/shared.ts'])
      await manager.completeTask(worktree2.id, ['src/shared.ts'])

      // Detect and handle conflict
      const changes = [
        { agentId: 'agent-001', files: ['src/shared.ts'] },
        { agentId: 'agent-002', files: ['src/shared.ts'] },
      ]
      const conflicts = resolver.detectConflicts(changes)

      // Try auto-merge (will fail for conflicting changes)
      const mergeResult = await resolver.attemptAutoMerge([worktree1, worktree2])

      // Escalate to human
      let escalation
      if (!mergeResult.success) {
        escalation = await resolver.escalateToHuman(conflicts[0])
      }

      // Assert
      expect(conflicts).toHaveLength(1)
      expect(mergeResult.success).toBe(false)
      expect(escalation?.assignedTo).toBeDefined()
    })
  })
})
