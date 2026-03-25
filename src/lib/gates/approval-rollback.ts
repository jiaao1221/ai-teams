/**
 * Approval & Rollback System
 *
 * Human approval gates and emergency rollback capabilities
 */

export interface ApprovalRequest {
  id: string
  prNumber: number
  branch: string
  author: string
  changes: string[]
  riskLevel: 'low' | 'medium' | 'high' | 'critical'
  status: 'pending' | 'approved' | 'rejected' | 'bypassed'
  requiredApprovers: number
  approvals: Array<{ reviewer: string; comment?: string; timestamp: Date }>
  rejections: Array<{ reviewer: string; reason: string; suggestions?: string[]; timestamp: Date }>
  createdAt: Date
  bypassInfo?: {
    bypassedBy: string
    reason: string
    incidentId?: string
  }
}

export interface ApprovalResult {
  approved: boolean
  status: ApprovalRequest['status']
  approvals?: Array<{ reviewer: string; comment?: string }>
  feedback?: string
  bypassed?: boolean
  bypassReason?: string
  error?: string
}

export interface ApprovalHistory {
  action: 'created' | 'approved' | 'rejected' | 'bypassed'
  timestamp: Date
  actor: string
  metadata?: Record<string, unknown>
}

export interface AuditReport {
  totalRequests: number
  approvedCount: number
  rejectedCount: number
  bypassedCount: number
  averageApprovalTime: number
}

export interface RollbackInfo {
  canRollback: boolean
  previousCommit: string
  affectedFiles: string[]
}

export interface RollbackResult {
  success: boolean
  previousCommit?: string
  newCommit?: string
  verified?: boolean
  prNumber?: number
  branch?: string
  requiresApproval?: boolean
  error?: string
}

export interface ApprovalGate {
  name: string
  requiredApprovers: number
  approverRoles: string[]
}

interface ApprovalSystemOptions {
  approvers?: string[]
  timeoutHours?: number
  bypassAllowed?: boolean
  bypassRoles?: string[]
}

type Notifier = (message: string) => Promise<void>

/**
 * Approval System - Manages human approval workflow
 */
export class ApprovalSystem {
  private requests: Map<string, ApprovalRequest> = new Map()
  private history: Map<string, ApprovalHistory[]> = new Map()
  private options: ApprovalSystemOptions
  private notifier?: Notifier

  constructor(options: ApprovalSystemOptions = {}) {
    this.options = {
      timeoutHours: 24,
      bypassAllowed: false,
      ...options,
    }
  }

  setNotifier(notifier: Notifier): void {
    this.notifier = notifier
  }

  /**
   * Create approval request for PR
   */
  async createRequest(pr: {
    number: number
    branch: string
    author: string
    changes: string[]
    riskLevel: ApprovalRequest['riskLevel']
    createdAt?: Date
  }): Promise<ApprovalRequest> {
    const id = `approval-${pr.number}-${Date.now()}`

    // Determine required approvers based on risk
    const requiredApprovers = this.getRequiredApprovers(pr.riskLevel)

    const request: ApprovalRequest = {
      id,
      prNumber: pr.number,
      branch: pr.branch,
      author: pr.author,
      changes: pr.changes,
      riskLevel: pr.riskLevel,
      status: 'pending',
      requiredApprovers,
      approvals: [],
      rejections: [],
      createdAt: pr.createdAt || new Date(),
    }

    this.requests.set(id, request)
    this.addHistory(id, {
      action: 'created',
      timestamp: new Date(),
      actor: pr.author,
    })

    return request
  }

  /**
   * Get required approvers based on risk level
   */
  private getRequiredApprovers(riskLevel: ApprovalRequest['riskLevel']): number {
    const levels: Record<string, number> = {
      low: 1,
      medium: 1,
      high: 2,
      critical: 2,
    }
    return levels[riskLevel] || 1
  }

  /**
   * Notify approvers
   */
  async notifyApprovers(requestId: string): Promise<void> {
    const request = this.requests.get(requestId)
    if (!request) throw new Error(`Request ${requestId} not found`)

    if (this.notifier) {
      await this.notifier(
        `Approval required for PR #${request.prNumber} (${request.riskLevel} risk)`
      )
    }
  }

  /**
   * Approve request
   */
  async approve(
    requestId: string,
    reviewer: string,
    options: { comment?: string } = {}
  ): Promise<ApprovalResult> {
    const request = this.requests.get(requestId)
    if (!request) throw new Error(`Request ${requestId} not found`)

    // Check if can approve
    if (reviewer === request.author) {
      return { approved: false, status: request.status, error: 'Cannot approve own PR' }
    }

    // Add approval
    request.approvals.push({
      reviewer,
      comment: options.comment,
      timestamp: new Date(),
    })

    this.addHistory(requestId, {
      action: 'approved',
      timestamp: new Date(),
      actor: reviewer,
      metadata: { comment: options.comment },
    })

    // Check if fully approved
    if (request.approvals.length >= request.requiredApprovers) {
      request.status = 'approved'
    }

    return {
      approved: request.status === 'approved',
      status: request.status,
      approvals: request.approvals.map((a) => ({
        reviewer: a.reviewer,
        comment: a.comment,
      })),
    }
  }

  /**
   * Reject request
   */
  async reject(
    requestId: string,
    reviewer: string,
    options: { reason: string; suggestions?: string[] }
  ): Promise<ApprovalResult> {
    const request = this.requests.get(requestId)
    if (!request) throw new Error(`Request ${requestId} not found`)

    request.rejections.push({
      reviewer,
      reason: options.reason,
      suggestions: options.suggestions,
      timestamp: new Date(),
    })

    request.status = 'rejected'

    this.addHistory(requestId, {
      action: 'rejected',
      timestamp: new Date(),
      actor: reviewer,
      metadata: { reason: options.reason },
    })

    return {
      approved: false,
      status: 'rejected',
      feedback: options.reason,
    }
  }

  /**
   * Check if user can approve
   */
  async canApprove(user: string, requestId: string): Promise<boolean> {
    const request = this.requests.get(requestId)
    if (!request) return false

    // Cannot approve own PR
    if (user === request.author) return false

    // Check if in approvers list (if configured)
    if (this.options.approvers && this.options.approvers.length > 0) {
      return this.options.approvers.includes(user)
    }

    return true
  }

  /**
   * Check if request is expired
   */
  async isExpired(requestId: string): Promise<boolean> {
    const request = this.requests.get(requestId)
    if (!request) return true

    const timeoutMs = (this.options.timeoutHours || 24) * 60 * 60 * 1000
    const elapsed = Date.now() - request.createdAt.getTime()

    return elapsed > timeoutMs
  }

  /**
   * Bypass approval (emergency)
   */
  async bypass(
    requestId: string,
    user: string,
    options: { reason: string; incidentId?: string }
  ): Promise<ApprovalResult> {
    // Check if bypass is allowed
    if (!this.options.bypassAllowed) {
      return { approved: false, status: 'pending', bypassed: false, error: 'Bypass not allowed' }
    }

    // Check if user has bypass role
    if (this.options.bypassRoles && !this.options.bypassRoles.some((role) => user.includes(role))) {
      return { approved: false, status: 'pending', bypassed: false, error: 'Unauthorized to bypass' }
    }

    const request = this.requests.get(requestId)
    if (!request) throw new Error(`Request ${requestId} not found`)

    request.status = 'approved'
    request.bypassInfo = {
      bypassedBy: user,
      reason: options.reason,
      incidentId: options.incidentId,
    }

    this.addHistory(requestId, {
      action: 'bypassed',
      timestamp: new Date(),
      actor: user,
      metadata: { reason: options.reason, incidentId: options.incidentId },
    })

    return {
      approved: true,
      bypassed: true,
      bypassReason: options.reason,
      status: 'approved',
    }
  }

  /**
   * Get approval status
   */
  async getStatus(requestId: string): Promise<{ status: ApprovalRequest['status']; approved: boolean }> {
    const request = this.requests.get(requestId)
    if (!request) throw new Error(`Request ${requestId} not found`)

    return {
      status: request.status,
      approved: request.status === 'approved',
    }
  }

  /**
   * Get approval history
   */
  async getHistory(requestId: string): Promise<ApprovalHistory[]> {
    return this.history.get(requestId) || []
  }

  /**
   * Add history entry
   */
  private addHistory(requestId: string, entry: ApprovalHistory): void {
    if (!this.history.has(requestId)) {
      this.history.set(requestId, [])
    }
    this.history.get(requestId)!.push(entry)
  }

  /**
   * Generate audit report
   */
  async generateAuditReport(): Promise<AuditReport> {
    const requests = Array.from(this.requests.values())

    const approved = requests.filter((r) => r.status === 'approved')
    const rejected = requests.filter((r) => r.status === 'rejected')
    const bypassed = requests.filter((r) => r.bypassInfo)

    // Calculate average approval time
    let totalApprovalTime = 0
    let approvedWithTime = 0

    for (const request of approved) {
      if (request.approvals.length > 0) {
        const firstApproval = request.approvals[0]
        const approvalTime = firstApproval.timestamp.getTime() - request.createdAt.getTime()
        totalApprovalTime += approvalTime
        approvedWithTime++
      }
    }

    const averageApprovalTime =
      approvedWithTime > 0 ? totalApprovalTime / approvedWithTime / (1000 * 60 * 60) : 0 // hours

    return {
      totalRequests: requests.length,
      approvedCount: approved.length,
      rejectedCount: rejected.length,
      bypassedCount: bypassed.length,
      averageApprovalTime,
    }
  }
}

/**
 * Rollback Manager - Handles emergency rollbacks
 */
export class RollbackManager {
  private notifier?: (event: { type: string; severity: string; message: string }) => Promise<void>

  setNotifier(
    notifier: (event: { type: string; severity: string; message: string }) => Promise<void>
  ): void {
    this.notifier = notifier
  }

  /**
   * Rollback to previous commit
   */
  async rollback(
    params: {
      branch: string
      toCommit: string
      reason: string
    },
    exec?: (command: string) => Promise<{ stdout: string; stderr: string }>
  ): Promise<RollbackResult> {
    if (!exec) {
      return { success: false }
    }

    try {
      // Create revert commit
      await exec(`git revert --no-commit ${params.toCommit}..HEAD`)

      // Verify rollback
      const { stdout } = await exec('git rev-parse HEAD')
      const currentCommit = stdout.trim()

      // Notify
      if (this.notifier) {
        await this.notifier({
          type: 'rollback',
          severity: 'critical',
          message: `Rolled back ${params.branch} to ${params.toCommit}: ${params.reason}`,
        })
      }

      return {
        success: true,
        previousCommit: params.toCommit,
        newCommit: currentCommit,
        verified: currentCommit !== params.toCommit,
      }
    } catch (error) {
      return {
        success: false,
        error: String(error),
      }
    }
  }

  /**
   * Create rollback PR
   */
  async createRollbackPR(params: {
    branch: string
    toCommit: string
    reason: string
  }): Promise<RollbackResult> {
    const rollbackBranch = `rollback/${params.branch}/${Date.now()}`

    return {
      success: true,
      prNumber: Date.now(), // Mock PR number
      branch: rollbackBranch,
      requiresApproval: true,
    }
  }

  /**
   * Get rollback info
   */
  async getRollbackInfo(branch: string, featureBranch: string): Promise<RollbackInfo> {
    return {
      canRollback: true,
      previousCommit: `base-${featureBranch}`,
      affectedFiles: [],
    }
  }
}
