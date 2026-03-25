/**
 * GitHub Webhook Handler Tests - TDD
 *
 * Test-driven development for webhook event handling
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GitHubWebhookHandler } from '../../src/lib/gates/github-webhook-handler'
import type { SubmissionCoordinator } from '../../src/lib/gates/submission-coordinator'
import { createHmac } from 'crypto'

describe('GitHubWebhookHandler', () => {
  let handler: GitHubWebhookHandler
  let mockCoordinator: SubmissionCoordinator
  const webhookSecret = 'test-webhook-secret'

  beforeEach(() => {
    mockCoordinator = {
      handleCheckRunCompleted: vi.fn().mockResolvedValue(undefined),
      handlePullRequestEvent: vi.fn().mockResolvedValue(undefined),
      handlePullRequestReview: vi.fn().mockResolvedValue(undefined),
      handlePullRequestClosed: vi.fn().mockResolvedValue(undefined),
    } as unknown as SubmissionCoordinator

    handler = new GitHubWebhookHandler(mockCoordinator, webhookSecret)
  })

  describe('Stage 1: Webhook Signature Verification', () => {
    it('should verify valid webhook signature', async () => {
      // Arrange
      const payload = JSON.stringify({ action: 'completed', check_run: { id: 123 } })
      const signature = createHmac('sha256', webhookSecret)
        .update(payload)
        .digest('hex')

      // Act
      const result = await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(true)
    })

    it('should reject invalid webhook signature', async () => {
      // Arrange
      const payload = JSON.stringify({ action: 'completed' })
      const invalidSignature = 'sha256=invalidsignature123'

      // Act
      const result = await handler.handleEvent(payload, {
        'x-hub-signature-256': invalidSignature,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('signature')
    })

    it('should reject missing signature', async () => {
      // Arrange
      const payload = JSON.stringify({ action: 'completed' })

      // Act
      const result = await handler.handleEvent(payload, {
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('signature')
    })

    it('should handle malformed signature header', async () => {
      // Arrange
      const payload = JSON.stringify({ action: 'completed' })

      // Act
      const result = await handler.handleEvent(payload, {
        'x-hub-signature-256': 'malformed',
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(false)
    })
  })

  describe('Stage 2: Event Routing', () => {
    it('should route check_run.completed event', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'completed',
        check_run: {
          id: 123,
          name: 'CI Tests',
          conclusion: 'failure',
          head_sha: 'abc123',
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(mockCoordinator.handleCheckRunCompleted).toHaveBeenCalledWith(
        expect.objectContaining({
          checkRunId: 123,
          name: 'CI Tests',
          conclusion: 'failure',
          headSha: 'abc123',
        })
      )
    })

    it('should route pull_request.opened event', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'opened',
        pull_request: {
          id: 456,
          number: 10,
          title: 'Feature PR',
          head: { ref: 'feature-branch', sha: 'def456' },
          base: { ref: 'main' },
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request',
      })

      // Assert
      expect(mockCoordinator.handlePullRequestEvent).toHaveBeenCalledWith(
        'opened',
        expect.objectContaining({
          prId: 456,
          prNumber: 10,
          title: 'Feature PR',
          branch: 'feature-branch',
        })
      )
    })

    it('should route pull_request.synchronize event', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'synchronize',
        pull_request: {
          id: 456,
          number: 10,
          title: 'Feature PR',
          head: { ref: 'feature-branch', sha: 'ghi789' },
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request',
      })

      // Assert
      expect(mockCoordinator.handlePullRequestEvent).toHaveBeenCalledWith(
        'synchronize',
        expect.any(Object)
      )
    })

    it('should route pull_request_review.submitted event', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'submitted',
        pull_request: {
          id: 456,
          number: 10,
        },
        review: {
          id: 789,
          state: 'approved',
          user: { login: 'reviewer-1' },
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request_review',
      })

      // Assert
      expect(mockCoordinator.handlePullRequestReview).toHaveBeenCalledWith(
        expect.objectContaining({
          prId: 456,
          prNumber: 10,
          reviewId: 789,
          state: 'approved',
          reviewer: 'reviewer-1',
        })
      )
    })

    it('should route pull_request.closed event', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'closed',
        pull_request: {
          id: 456,
          number: 10,
          merged: true,
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request',
      })

      // Assert
      expect(mockCoordinator.handlePullRequestClosed).toHaveBeenCalledWith(
        expect.objectContaining({
          prId: 456,
          prNumber: 10,
          merged: true,
        })
      )
    })

    it('should ignore unsupported events', async () => {
      // Arrange
      const payload = JSON.stringify({ action: 'created' })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      const result = await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'issues',
      })

      // Assert
      expect(result.success).toBe(true)
      expect(result.ignored).toBe(true)
      expect(mockCoordinator.handleCheckRunCompleted).not.toHaveBeenCalled()
      expect(mockCoordinator.handlePullRequestEvent).not.toHaveBeenCalled()
    })
  })

  describe('Stage 3: Check Run Event Handling', () => {
    it('should dispatch fix on CI failure', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'completed',
        check_run: {
          id: 123,
          name: 'Test Suite',
          conclusion: 'failure',
          head_sha: 'abc123',
          output: {
            title: 'Tests failed',
            summary: '3 tests failed',
          },
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(mockCoordinator.handleCheckRunCompleted).toHaveBeenCalledWith(
        expect.objectContaining({
          checkRunId: 123,
          conclusion: 'failure',
          shouldDispatchFix: true,
        })
      )
    })

    it('should not dispatch fix on CI success', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'completed',
        check_run: {
          id: 123,
          name: 'Test Suite',
          conclusion: 'success',
          head_sha: 'abc123',
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(mockCoordinator.handleCheckRunCompleted).toHaveBeenCalledWith(
        expect.objectContaining({
          conclusion: 'success',
          shouldDispatchFix: false,
        })
      )
    })

    it('should ignore non-completed check_run events', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'created',
        check_run: { id: 123, name: 'Test Suite' },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      const result = await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(true)
      expect(result.ignored).toBe(true)
      expect(mockCoordinator.handleCheckRunCompleted).not.toHaveBeenCalled()
    })
  })

  describe('Stage 4: Pull Request Review Handling', () => {
    it('should trigger merge on approval', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'submitted',
        pull_request: {
          id: 456,
          number: 10,
          title: 'Feature PR',
        },
        review: {
          id: 789,
          state: 'approved',
          user: { login: 'senior-dev' },
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request_review',
      })

      // Assert
      expect(mockCoordinator.handlePullRequestReview).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'approved',
          reviewer: 'senior-dev',
          shouldMerge: true,
        })
      )
    })

    it('should request changes on review comment', async () => {
      // Arrange
      const payload = JSON.stringify({
        action: 'submitted',
        pull_request: {
          id: 456,
          number: 10,
        },
        review: {
          id: 789,
          state: 'changes_requested',
          user: { login: 'reviewer-2' },
          body: 'Please fix the error handling',
        },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request_review',
      })

      // Assert
      expect(mockCoordinator.handlePullRequestReview).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'changes_requested',
          reviewer: 'reviewer-2',
          comment: 'Please fix the error handling',
          shouldMerge: false,
        })
      )
    })
  })

  describe('Stage 5: Error Handling', () => {
    it('should handle invalid JSON payload', async () => {
      // Arrange
      const invalidPayload = 'not valid json'
      const signature = createHmac('sha256', webhookSecret).update(invalidPayload).digest('hex')

      // Act
      const result = await handler.handleEvent(invalidPayload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('JSON')
    })

    it('should handle missing event type', async () => {
      // Arrange
      const payload = JSON.stringify({ action: 'completed' })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      const result = await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
      })

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('event')
    })

    it('should handle coordinator errors gracefully', async () => {
      // Arrange
      mockCoordinator.handleCheckRunCompleted = vi.fn().mockRejectedValue(new Error('DB error'))

      const payload = JSON.stringify({
        action: 'completed',
        check_run: { id: 123, name: 'Test', conclusion: 'failure' },
        repository: { full_name: 'owner/repo' },
      })
      const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex')

      // Act
      const result = await handler.handleEvent(payload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('DB error')
    })
  })

  describe('Stage 6: Configuration', () => {
    it('should work without secret in development mode', async () => {
      // Arrange
      const devHandler = new GitHubWebhookHandler(mockCoordinator, '')
      const payload = JSON.stringify({
        action: 'completed',
        check_run: { id: 123, name: 'Test', conclusion: 'success' },
        repository: { full_name: 'owner/repo' },
      })

      // Act
      const result = await devHandler.handleEvent(payload, {
        'x-github-event': 'check_run',
      })

      // Assert - should skip signature verification
      expect(result.success).toBe(true)
    })

    it('should reject empty secret in production mode', async () => {
      // Arrange
      const prodHandler = new GitHubWebhookHandler(mockCoordinator, '', { strict: true })
      const payload = JSON.stringify({ action: 'completed' })

      // Act
      const result = await prodHandler.handleEvent(payload, {
        'x-github-event': 'check_run',
      })

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('signature')
    })
  })

  describe('Integration: Complete Event Flow', () => {
    it('should handle complete PR lifecycle', async () => {
      // 1. PR opened
      const openPayload = JSON.stringify({
        action: 'opened',
        pull_request: { id: 456, number: 10, head: { ref: 'feature' } },
        repository: { full_name: 'owner/repo' },
      })
      let signature = createHmac('sha256', webhookSecret).update(openPayload).digest('hex')

      await handler.handleEvent(openPayload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request',
      })

      expect(mockCoordinator.handlePullRequestEvent).toHaveBeenCalledWith('opened', expect.any(Object))

      // 2. CI completes with failure
      const ciPayload = JSON.stringify({
        action: 'completed',
        check_run: { id: 123, name: 'Tests', conclusion: 'failure', head_sha: 'abc' },
        repository: { full_name: 'owner/repo' },
      })
      signature = createHmac('sha256', webhookSecret).update(ciPayload).digest('hex')

      await handler.handleEvent(ciPayload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'check_run',
      })

      expect(mockCoordinator.handleCheckRunCompleted).toHaveBeenCalledWith(
        expect.objectContaining({ conclusion: 'failure' })
      )

      // 3. PR approved
      const reviewPayload = JSON.stringify({
        action: 'submitted',
        pull_request: { id: 456, number: 10 },
        review: { id: 789, state: 'approved', user: { login: 'lead-dev' } },
        repository: { full_name: 'owner/repo' },
      })
      signature = createHmac('sha256', webhookSecret).update(reviewPayload).digest('hex')

      await handler.handleEvent(reviewPayload, {
        'x-hub-signature-256': `sha256=${signature}`,
        'x-github-event': 'pull_request_review',
      })

      expect(mockCoordinator.handlePullRequestReview).toHaveBeenCalledWith(
        expect.objectContaining({ state: 'approved', reviewer: 'lead-dev' })
      )
    })
  })
})
