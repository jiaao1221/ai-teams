/**
 * Approval & Rollback System Tests - TDD
 *
 * Test-driven development for human approval gates and rollback
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, vi } from 'vitest'
import {
  ApprovalSystem,
  RollbackManager,
  ApprovalGate,
  ApprovalRequest,
} from '../../src/lib/gates/approval-rollback'

describe('Approval & Rollback System', () => {
  describe('Stage 1: Approval Workflow', () => {
    it('should create approval request for PR', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const pr = {
        number: 123,
        branch: 'feature-login',
        author: 'agent-001',
        changes: ['src/auth.ts', 'src/login.ts'],
        riskLevel: 'medium',
      }

      // Act
      const request = await approval.createRequest(pr)

      // Assert
      expect(request.id).toBeDefined()
      expect(request.prNumber).toBe(123)
      expect(request.status).toBe('pending')
      expect(request.requiredApprovers).toBeGreaterThanOrEqual(1)
    })

    it('should require approver based on risk level', async () => {
      // Arrange
      const approval = new ApprovalSystem()

      // Act
      const lowRisk = await approval.createRequest({
        number: 1,
        branch: 'docs',
        author: 'agent-001',
        changes: ['README.md'],
        riskLevel: 'low',
      })

      const highRisk = await approval.createRequest({
        number: 2,
        branch: 'core',
        author: 'agent-001',
        changes: ['src/core.ts'],
        riskLevel: 'high',
      })

      // Assert
      expect(lowRisk.requiredApprovers).toBe(1)
      expect(highRisk.requiredApprovers).toBe(2)
    })

    it('should send notification to approvers', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const notifyMock = vi.fn().mockResolvedValue(undefined)
      approval.setNotifier(notifyMock)

      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Act
      await approval.notifyApprovers(request.id)

      // Assert
      expect(notifyMock).toHaveBeenCalled()
      const callArg = notifyMock.mock.calls[0][0]
      expect(callArg).toContain('pproval required')
    })

    it('should approve request', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Act
      const result = await approval.approve(request.id, 'reviewer-001', {
        comment: 'LGTM',
      })

      // Assert
      expect(result.approved).toBe(true)
      expect(result.approvals).toHaveLength(1)
      expect(result.approvals[0].reviewer).toBe('reviewer-001')
    })

    it('should reject request with feedback', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Act
      const result = await approval.reject(request.id, 'reviewer-001', {
        reason: 'Security concern',
        suggestions: ['Add input validation'],
      })

      // Assert
      expect(result.approved).toBe(false)
      expect(result.status).toBe('rejected')
      expect(result.feedback).toContain('Security concern')
    })

    it('should require multiple approvals for high-risk', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const request = await approval.createRequest({
        number: 123,
        branch: 'core',
        author: 'agent-001',
        changes: ['src/core.ts'],
        riskLevel: 'high',
      })

      // Act - First approval
      let result = await approval.approve(request.id, 'reviewer-001')
      expect(result.approved).toBe(false) // Still needs more
      expect(result.status).toBe('pending')

      // Act - Second approval
      result = await approval.approve(request.id, 'reviewer-002')
      expect(result.approved).toBe(true)
      expect(result.status).toBe('approved')
    })
  })

  describe('Stage 2: Approval Permission', () => {
    it('should check if user can approve', async () => {
      // Arrange
      const approval = new ApprovalSystem({
        approvers: ['senior-001', 'senior-002', 'lead-001'],
      })

      // Create a request to check against
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Act & Assert
      expect(await approval.canApprove('senior-001', request.id)).toBe(true)
      expect(await approval.canApprove('junior-001', request.id)).toBe(false)
    })

    it('should prevent author from approving own PR', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Act
      const canApprove = await approval.canApprove('agent-001', request.id)

      // Assert
      expect(canApprove).toBe(false)
    })

    it('should enforce approval timeout', async () => {
      // Arrange
      const approval = new ApprovalSystem({ timeoutHours: 24 })
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
        createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000), // 25 hours ago
      })

      // Act
      const isExpired = await approval.isExpired(request.id)

      // Assert
      expect(isExpired).toBe(true)
    })
  })

  describe('Stage 3: Emergency Rollback', () => {
    it('should rollback to previous commit', async () => {
      // Arrange
      const rollback = new RollbackManager()
      const mockExec = vi.fn()
        .mockResolvedValueOnce({ stdout: '', stderr: '' }) // git revert
        .mockResolvedValueOnce({ stdout: 'def456', stderr: '' }) // git rev-parse

      // Act
      const result = await rollback.rollback({
        branch: 'main',
        toCommit: 'abc123',
        reason: 'Critical bug in production',
      }, mockExec)

      // Assert
      expect(result.success).toBe(true)
      expect(result.previousCommit).toBe('abc123')
      expect(mockExec).toHaveBeenCalledWith(expect.stringContaining('git revert'))
    })

    it('should create rollback PR for review', async () => {
      // Arrange
      const rollback = new RollbackManager()

      // Act
      const result = await rollback.createRollbackPR({
        branch: 'main',
        toCommit: 'abc123',
        reason: 'Performance regression',
      })

      // Assert
      expect(result.prNumber).toBeDefined()
      expect(result.branch).toContain('rollback')
      expect(result.requiresApproval).toBe(true)
    })

    it('should notify team of rollback', async () => {
      // Arrange
      const rollback = new RollbackManager()
      const notifyMock = vi.fn().mockResolvedValue(undefined)
      rollback.setNotifier(notifyMock)
      const mockExec = vi.fn()
        .mockResolvedValueOnce({ stdout: '', stderr: '' })
        .mockResolvedValueOnce({ stdout: 'def456', stderr: '' })

      // Act
      await rollback.rollback({
        branch: 'main',
        toCommit: 'abc123',
        reason: 'Security vulnerability',
      }, mockExec)

      // Assert
      expect(notifyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'rollback',
          severity: 'critical',
        })
      )
    })

    it('should verify rollback success', async () => {
      // Arrange
      const rollback = new RollbackManager()
      const mockExec = vi.fn()
        .mockResolvedValueOnce({ stdout: '', stderr: '' }) // revert
        .mockResolvedValueOnce({ stdout: 'def456', stderr: '' }) // verify - different commit

      // Act
      const result = await rollback.rollback({
        branch: 'main',
        toCommit: 'abc123',
        reason: 'Bug fix',
      }, mockExec)

      // Assert
      expect(result.verified).toBe(true)
    })
  })

  describe('Stage 4: Approval History', () => {
    it('should record approval history', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Act
      await approval.approve(request.id, 'reviewer-001', { comment: 'Good' })
      await approval.approve(request.id, 'reviewer-002', { comment: 'LGTM' })

      const history = await approval.getHistory(request.id)

      // Assert
      expect(history.length).toBeGreaterThanOrEqual(2)
      expect(history.filter((h) => h.action === 'approved')).toHaveLength(2)
    })

    it('should generate audit report', async () => {
      // Arrange
      const approval = new ApprovalSystem()

      // Create and process multiple requests
      const req1 = await approval.createRequest({
        number: 1,
        branch: 'feature-a',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'low',
      })
      await approval.approve(req1.id, 'reviewer-001')

      const req2 = await approval.createRequest({
        number: 2,
        branch: 'feature-b',
        author: 'agent-002',
        changes: ['src/b.ts'],
        riskLevel: 'high',
      })
      await approval.reject(req2.id, 'reviewer-001', { reason: 'Issues found' })

      // Act
      const report = await approval.generateAuditReport()

      // Assert
      expect(report.totalRequests).toBe(2)
      expect(report.approvedCount).toBe(1)
      expect(report.rejectedCount).toBe(1)
      expect(report.averageApprovalTime).toBeDefined()
    })
  })

  describe('Stage 5: Bypass Mechanism', () => {
    it('should allow emergency bypass', async () => {
      // Arrange
      const approval = new ApprovalSystem({
        bypassAllowed: true,
        bypassRoles: ['incident-commander', 'tech-lead'],
      })

      const request = await approval.createRequest({
        number: 123,
        branch: 'hotfix',
        author: 'agent-001',
        changes: ['src/critical.ts'],
        riskLevel: 'critical',
      })

      // Act
      const result = await approval.bypass(request.id, 'tech-lead-001', {
        reason: 'Production outage',
        incidentId: 'INC-2024-001',
      })

      // Assert
      expect(result.bypassed).toBe(true)
      expect(result.approved).toBe(true)
      expect(result.bypassReason).toBe('Production outage')
    })

    it('should reject unauthorized bypass', async () => {
      // Arrange
      const approval = new ApprovalSystem({
        bypassAllowed: true,
        bypassRoles: ['tech-lead'],
      })

      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Act
      const result = await approval.bypass(request.id, 'developer-001', {
        reason: 'Urgent',
      })

      // Assert
      expect(result.bypassed).toBe(false)
      expect(result.error).toContain('Unauthorized')
    })

    it('should log all bypass attempts', async () => {
      // Arrange
      const approval = new ApprovalSystem({
        bypassAllowed: true,
        bypassRoles: ['tech-lead'],
      })

      const request = await approval.createRequest({
        number: 123,
        branch: 'hotfix',
        author: 'agent-001',
        changes: ['src/critical.ts'],
        riskLevel: 'critical',
      })

      // Act
      await approval.bypass(request.id, 'tech-lead-001', {
        reason: 'Production outage',
        incidentId: 'INC-2024-001',
      })

      const history = await approval.getHistory(request.id)

      // Assert
      const bypassEvent = history.find((h) => h.action === 'bypassed')
      expect(bypassEvent).toBeDefined()
      expect(bypassEvent.metadata?.incidentId).toBe('INC-2024-001')
    })
  })

  describe('Integration: Complete Approval Flow', () => {
    it('should handle full approval to merge flow', async () => {
      // Arrange
      const approval = new ApprovalSystem()
      const rollback = new RollbackManager()

      // Create PR
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-login',
        author: 'agent-001',
        changes: ['src/auth.ts', 'src/login.ts'],
        riskLevel: 'high',
      })

      // Notify approvers
      const notifyMock = vi.fn()
      approval.setNotifier(notifyMock)
      await approval.notifyApprovers(request.id)

      // Get approvals
      await approval.approve(request.id, 'reviewer-001', { comment: 'Good implementation' })
      await approval.approve(request.id, 'reviewer-002', { comment: 'LGTM' })

      // Verify approved
      const status = await approval.getStatus(request.id)
      expect(status.approved).toBe(true)

      // Get approval history
      const history = await approval.getHistory(request.id)
      expect(history.filter((h) => h.action === 'approved')).toHaveLength(2)

      // Simulate post-merge rollback capability
      const rollbackInfo = await rollback.getRollbackInfo('main', 'feature-login')
      expect(rollbackInfo.canRollback).toBe(true)
      expect(rollbackInfo.previousCommit).toBeDefined()
    })

    it('should handle rejection and resubmission', async () => {
      // Arrange
      const approval = new ApprovalSystem()

      // Initial submission
      const request = await approval.createRequest({
        number: 123,
        branch: 'feature-x',
        author: 'agent-001',
        changes: ['src/a.ts'],
        riskLevel: 'medium',
      })

      // Rejected
      await approval.reject(request.id, 'reviewer-001', {
        reason: 'Need tests',
        suggestions: ['Add unit tests'],
      })

      // Author fixes and resubmits
      const newRequest = await approval.createRequest({
        number: 124,
        branch: 'feature-x-v2',
        author: 'agent-001',
        changes: ['src/a.ts', 'src/a.test.ts'],
        riskLevel: 'medium',
      })

      // Approved
      await approval.approve(newRequest.id, 'reviewer-001')

      // Assert
      expect((await approval.getStatus(request.id)).status).toBe('rejected')
      expect((await approval.getStatus(newRequest.id)).status).toBe('approved')
    })
  })
})
