/**
 * Submission Coordinator Tests - TDD
 *
 * Test-driven development for the central orchestrator
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SubmissionCoordinator } from '../../src/lib/gates/submission-coordinator'
import type { GitProvider } from '../../src/lib/gates/git-provider'

describe('Submission Coordinator', () => {
  let coordinator: SubmissionCoordinator
  let mockGitProvider: GitProvider
  let mockRepositories: any

  beforeEach(() => {
    // Mock Git Provider
    mockGitProvider = {
      createPR: vi.fn(),
      getPR: vi.fn(),
      updatePR: vi.fn(),
      mergePR: vi.fn(),
      createBranch: vi.fn(),
      deleteBranch: vi.fn(),
      getCIChecks: vi.fn(),
      parseWebhookEvent: vi.fn(),
    }

    // Mock Repositories with sensible defaults
    mockRepositories = {
      pullRequest: {
        create: vi.fn(),
        findById: vi.fn().mockResolvedValue({
          id: 'pr-123',
          prNumber: 123,
          status: 'checks_failed',
          currentApprovals: 0,
          requiredApprovals: 2,
        }),
        updateStatus: vi.fn().mockResolvedValue(undefined),
        listNeedingAttention: vi.fn().mockResolvedValue([]),
      },
      ciFailure: {
        create: vi.fn().mockResolvedValue({ id: 'fail-001' }),
        findUnresolved: vi.fn().mockResolvedValue([]),
        markResolved: vi.fn().mockResolvedValue(undefined),
      },
      fixAttempt: {
        create: vi.fn().mockResolvedValue({ id: 'attempt-001' }),
        listByFailure: vi.fn().mockResolvedValue([]),
      },
      coordinatorTask: {
        create: vi.fn().mockResolvedValue({ id: 'task-001' }),
        update: vi.fn().mockResolvedValue(undefined),
        findByPR: vi.fn().mockResolvedValue([]),
      },
      agentActivity: {
        log: vi.fn().mockResolvedValue({ id: 'act-001' }),
      },
    }

    coordinator = new SubmissionCoordinator(mockGitProvider, mockRepositories)
  })

  describe('Stage 1: PR Creation', () => {
    it('should create PR and track in database', async () => {
      // Arrange
      const params = {
        projectId: 'proj-001',
        title: 'Feature: Add login',
        body: 'Implements user login',
        branch: 'feature-login',
        baseBranch: 'main',
        authorAgentId: 'agent-001',
      }

      mockGitProvider.createPR.mockResolvedValue({
        number: 123,
        state: 'open',
        title: params.title,
        body: params.body,
        head: { ref: params.branch, sha: 'abc123' },
        base: { ref: params.baseBranch, sha: 'def456' },
        mergeable: true,
        mergeableState: 'clean',
        draft: false,
      })

      mockRepositories.pullRequest.create.mockResolvedValue({
        id: 'pr-123',
        prNumber: 123,
        status: 'awaiting_checks',
      })

      // Act
      const result = await coordinator.createPR(params)

      // Assert
      expect(result.prNumber).toBe(123)
      expect(mockGitProvider.createPR).toHaveBeenCalledWith({
        title: params.title,
        body: params.body,
        head: params.branch,
        base: params.baseBranch,
        draft: undefined,
      })
      expect(mockRepositories.pullRequest.create).toHaveBeenCalled()
      expect(mockRepositories.agentActivity.log).toHaveBeenCalledWith({
        agentId: 'agent-001',
        activityType: 'pr_created',
        prId: expect.any(String),
      })
    })
  })

  describe('Stage 2: CI Failure Handling', () => {
    it('should detect CI failures and create fix task', async () => {
      // Arrange
      const prId = 'pr-123'
      const prNumber = 123

      mockRepositories.pullRequest.findById.mockResolvedValue({
        id: prId,
        prNumber,
        status: 'awaiting_checks',
      })

      mockGitProvider.getCIChecks.mockResolvedValue([
        { name: 'ESLint', status: 'completed', conclusion: 'failure', output: 'Lint errors' },
        { name: 'Tests', status: 'completed', conclusion: 'success', output: '' },
      ])

      mockRepositories.ciFailure.create.mockResolvedValue({ id: 'fail-001' })
      mockRepositories.coordinatorTask.create.mockResolvedValue({ id: 'task-001' })

      // Act
      await coordinator.checkCIStatus(prId)

      // Assert
      expect(mockRepositories.ciFailure.create).toHaveBeenCalledWith({
        prId,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Lint errors',
        fixableType: 'auto',
      })
      expect(mockRepositories.pullRequest.updateStatus).toHaveBeenCalledWith(prId, 'checks_failed')
    })

    it('should skip if all checks pass', async () => {
      // Arrange
      const prId = 'pr-123'

      mockRepositories.pullRequest.findById.mockResolvedValue({
        id: prId,
        prNumber: 123,
        status: 'awaiting_checks',
      })

      mockGitProvider.getCIChecks.mockResolvedValue([
        { name: 'ESLint', status: 'completed', conclusion: 'success', output: '' },
        { name: 'Tests', status: 'completed', conclusion: 'success', output: '' },
      ])

      // Act
      await coordinator.checkCIStatus(prId)

      // Assert
      expect(mockRepositories.ciFailure.create).not.toHaveBeenCalled()
      expect(mockRepositories.pullRequest.updateStatus).toHaveBeenCalledWith(prId, 'awaiting_review')
    })
  })

  describe('Stage 3: Auto-Fix Dispatch', () => {
    beforeEach(() => {
      // Default mock for ciFailure.findUnresolved to prevent undefined errors
      mockRepositories.ciFailure.findUnresolved.mockResolvedValue([])
    })

    it('should dispatch fix task to agent', async () => {
      // Arrange
      const failureId = 'fail-001'
      const prId = 'pr-123'

      mockRepositories.ciFailure.findUnresolved.mockResolvedValue([
        {
          id: failureId,
          prId,
          checkName: 'ESLint',
          checkType: 'lint',
          fixableType: 'auto',
        },
      ])

      mockRepositories.fixAttempt.listByFailure.mockResolvedValue([])

      const fixAgent = {
        id: 'agent-fix-001',
        capabilities: ['lint', 'typescript'],
      }

      // Act
      const result = await coordinator.dispatchFix(prId, [fixAgent])

      // Assert
      expect(result.assigned).toBe(true)
      expect(result.agentId).toBe('agent-fix-001')
      expect(mockRepositories.coordinatorTask.create).toHaveBeenCalled()
    })

    it('should escalate to human if max retries exceeded', async () => {
      // Arrange
      const failureId = 'fail-001'
      const prId = 'pr-123'

      mockRepositories.ciFailure.findUnresolved.mockResolvedValue([
        {
          id: failureId,
          prId,
          checkName: 'Tests',
          checkType: 'test',
          fixableType: 'manual',
        },
      ])

      // Already tried 3 times
      mockRepositories.fixAttempt.listByFailure.mockResolvedValue([
        { attemptNumber: 1 },
        { attemptNumber: 2 },
        { attemptNumber: 3 },
      ])

      // Act
      const result = await coordinator.dispatchFix(prId, [])

      // Assert
      expect(result.assigned).toBe(false)
      expect(result.escalated).toBe(true)
      expect(mockRepositories.agentActivity.log).toHaveBeenCalledWith({
        agentId: 'system',
        activityType: 'escalated_to_human',
        prId,
        details: { reason: 'max_retries_exceeded', failureId },
      })
    })
  })

  describe('Stage 4: Fix Verification', () => {
    it('should verify fix and update status', async () => {
      // Arrange
      const prId = 'pr-123'
      const failureId = 'fail-001'

      mockRepositories.ciFailure.markResolved.mockResolvedValue(undefined)
      mockRepositories.pullRequest.updateStatus.mockResolvedValue(undefined)

      // All failures resolved
      mockRepositories.ciFailure.findUnresolved.mockResolvedValue([])

      // Act
      await coordinator.onFixCompleted(prId, failureId, {
        success: true,
        commitSha: 'fix-abc123',
      })

      // Assert
      expect(mockRepositories.ciFailure.markResolved).toHaveBeenCalledWith(failureId)
      expect(mockRepositories.pullRequest.updateStatus).toHaveBeenCalledWith(prId, 'awaiting_review')
    })

    it('should handle fix failure', async () => {
      // Arrange
      const prId = 'pr-123'
      const failureId = 'fail-001'

      mockRepositories.fixAttempt.create.mockResolvedValue({ id: 'attempt-002' })

      // Act
      await coordinator.onFixCompleted(prId, failureId, {
        success: false,
        error: 'Still has errors',
      })

      // Assert
      expect(mockRepositories.fixAttempt.create).toHaveBeenCalledWith({
        failureId,
        agentId: expect.any(String),
        attemptNumber: expect.any(Number),
        strategyType: expect.any(String),
        success: false,
        errorMessage: 'Still has errors',
      })
    })
  })

  describe('Stage 5: Approval Handling', () => {
    it('should handle PR approval', async () => {
      // Arrange
      const prId = 'pr-123'

      // First approval out of 2 required - should NOT change status
      mockRepositories.pullRequest.findById.mockResolvedValue({
        id: prId,
        prNumber: 123,
        currentApprovals: 0,
        requiredApprovals: 2,
        status: 'awaiting_review',
      })

      // Act
      await coordinator.onApproval(prId, 'reviewer-001', { comment: 'LGTM' })

      // Assert - after first approval (0+1=1 < 2), status should not change
      expect(mockRepositories.pullRequest.updateStatus).not.toHaveBeenCalledWith(prId, 'approved')
    })

    it('should mark ready to merge when fully approved', async () => {
      // Arrange
      const prId = 'pr-123'

      mockRepositories.pullRequest.findById.mockResolvedValue({
        id: prId,
        prNumber: 123,
        currentApprovals: 1,
        requiredApprovals: 2,
        status: 'awaiting_review',
      })

      // Act - Second approval (1+1=2 >= 2 required)
      await coordinator.onApproval(prId, 'reviewer-002', { comment: 'Approved' })

      // Assert - PR should now be approved
      expect(mockRepositories.pullRequest.updateStatus).toHaveBeenCalledWith(prId, 'approved')
    })
  })

  describe('Stage 6: Polling Loop', () => {
    it('should poll PRs needing attention', async () => {
      // Arrange
      mockRepositories.pullRequest.listNeedingAttention.mockResolvedValue([
        { id: 'pr-001', prNumber: 1, status: 'checks_failed' },
        { id: 'pr-002', prNumber: 2, status: 'awaiting_review' },
      ])

      // Act
      await coordinator.pollProject('proj-001')

      // Assert
      expect(mockRepositories.pullRequest.listNeedingAttention).toHaveBeenCalledWith('proj-001')
    })
  })

  describe('Integration: Complete Flow', () => {
    it('should handle full PR lifecycle', async () => {
      // 1. Create PR
      mockGitProvider.createPR.mockResolvedValue({
        number: 999,
        state: 'open',
        title: 'Test PR',
        body: 'Test',
        head: { ref: 'feature', sha: 'abc' },
        base: { ref: 'main', sha: 'def' },
        mergeable: true,
        mergeableState: 'clean',
        draft: false,
      })

      mockRepositories.pullRequest.create.mockResolvedValue({ id: 'pr-999', prNumber: 999 })

      const pr = await coordinator.createPR({
        projectId: 'proj-001',
        title: 'Test PR',
        body: 'Test',
        branch: 'feature',
        authorAgentId: 'agent-001',
      })

      expect(pr.prNumber).toBe(999)

      // 2. CI fails
      mockRepositories.pullRequest.findById.mockResolvedValue({
        id: 'pr-999',
        prNumber: 999,
        status: 'awaiting_checks',
      })
      mockGitProvider.getCIChecks.mockResolvedValue([
        { name: 'ESLint', status: 'completed', conclusion: 'failure', output: 'Errors' },
      ])
      mockRepositories.ciFailure.create.mockResolvedValue({ id: 'fail-001' })
      mockRepositories.pullRequest.updateStatus.mockResolvedValue(undefined)

      await coordinator.checkCIStatus('pr-999')

      expect(mockRepositories.ciFailure.create).toHaveBeenCalled()

      // 3. Dispatch fix
      mockRepositories.ciFailure.findUnresolved.mockResolvedValue([
        { id: 'fail-001', prId: 'pr-999', checkName: 'ESLint', checkType: 'lint', fixableType: 'auto' },
      ])
      mockRepositories.fixAttempt.listByFailure.mockResolvedValue([])
      const fixResult = await coordinator.dispatchFix('pr-999', [{ id: 'fixer-001', capabilities: ['lint'] }])

      expect(fixResult.assigned).toBe(true)
    })
  })
})
