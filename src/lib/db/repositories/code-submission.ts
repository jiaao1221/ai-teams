/**
 * Code Submission System - Database Repositories
 *
 * Persistent storage for PR lifecycle, CI failures, fix attempts, and agent activities
 */

import { eq, and, inArray, desc, isNull } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from '../schema'

// ============================================================================
// Types
// ============================================================================

export type PRStatus =
  | 'draft'
  | 'awaiting_checks'
  | 'checks_failed'
  | 'awaiting_review'
  | 'changes_requested'
  | 'approved'
  | 'merging'
  | 'merged'
  | 'closed'
  | 'rolled_back'

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical'

export type CheckType = 'lint' | 'format' | 'type' | 'build' | 'test' | 'security' | 'other'

export type FixableType = 'auto' | 'manual' | 'unknown'

export type ActivityType =
  | 'task_assigned'
  | 'task_started'
  | 'task_completed'
  | 'task_failed'
  | 'pr_created'
  | 'pr_updated'
  | 'fix_applied'
  | 'conflict_detected'
  | 'escalated_to_human'

export interface CreatePRInput {
  projectId: string
  providerId: string
  prNumber: number
  title: string
  description?: string
  branch: string
  baseBranch?: string
  authorAgentId?: string
  headSha: string
  baseSha: string
  status: PRStatus
  riskLevel?: RiskLevel
  metadata?: Record<string, unknown>
}

export interface CreateCIFailureInput {
  prId: string
  checkName: string
  checkType: CheckType
  status: string
  message: string
  rawOutput?: string
  fixableType?: FixableType
}

export interface CreateFixAttemptInput {
  failureId: string
  agentId: string
  attemptNumber: number
  strategyType: string
  commandsExecuted?: string[]
  filesChanged?: string[]
  success: boolean
  errorMessage?: string
  commitSha?: string
}

export interface CreateAgentActivityInput {
  agentId: string
  activityType: ActivityType
  prId?: string
  taskId?: string
  details?: Record<string, unknown>
}

// ============================================================================
// PullRequestRepository
// ============================================================================

export class PullRequestRepository {
  constructor(private db: BetterSQLite3Database<typeof schema>) {}

  async create(input: CreatePRInput) {
    const id = `pr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const now = new Date().toISOString()

    const record = {
      id,
      projectId: input.projectId,
      providerId: input.providerId,
      prNumber: input.prNumber,
      title: input.title,
      description: input.description ?? null,
      branch: input.branch,
      baseBranch: input.baseBranch ?? 'main',
      authorAgentId: input.authorAgentId ?? null,
      status: input.status,
      riskLevel: input.riskLevel ?? null,
      headSha: input.headSha,
      baseSha: input.baseSha,
      mergeCommitSha: null,
      requiredApprovals: 1,
      currentApprovals: 0,
      isDraft: false,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      createdAt: now,
      updatedAt: now,
      mergedAt: null,
      closedAt: null,
    }

    await this.db.insert(schema.pullRequests).values(record)

    return {
      ...record,
      isDraft: Boolean(record.isDraft),
      metadata: input.metadata ?? null,
    }
  }

  async findById(id: string) {
    const result = await this.db
      .select()
      .from(schema.pullRequests)
      .where(eq(schema.pullRequests.id, id))
      .get()

    if (!result) return null

    return this.mapRecord(result)
  }

  async findByNumber(projectId: string, prNumber: number) {
    const result = await this.db
      .select()
      .from(schema.pullRequests)
      .where(
        and(
          eq(schema.pullRequests.projectId, projectId),
          eq(schema.pullRequests.prNumber, prNumber)
        )
      )
      .get()

    if (!result) return null

    return this.mapRecord(result)
  }

  async updateStatus(id: string, status: PRStatus) {
    const now = new Date().toISOString()

    await this.db
      .update(schema.pullRequests)
      .set({
        status,
        updatedAt: now,
        ...(status === 'merged' ? { mergedAt: now } : {}),
        ...(status === 'closed' ? { closedAt: now } : {}),
      })
      .where(eq(schema.pullRequests.id, id))
  }

  async listByStatus(projectId: string, statuses: PRStatus[]) {
    const results = await this.db
      .select()
      .from(schema.pullRequests)
      .where(
        and(
          eq(schema.pullRequests.projectId, projectId),
          inArray(schema.pullRequests.status, statuses)
        )
      )
      .all()

    return results.map((r) => this.mapRecord(r))
  }

  async listNeedingAttention(projectId: string) {
    const attentionStatuses: PRStatus[] = [
      'checks_failed',
      'awaiting_review',
      'changes_requested',
    ]

    return this.listByStatus(projectId, attentionStatuses)
  }

  private mapRecord(record: Record<string, unknown>) {
    return {
      ...record,
      isDraft: Boolean(record.isDraft),
      metadata: record.metadata ? JSON.parse(record.metadata) : null,
    }
  }
}

// ============================================================================
// CIFailureRepository
// ============================================================================

export class CIFailureRepository {
  constructor(private db: BetterSQLite3Database<typeof schema>) {}

  async create(input: CreateCIFailureInput) {
    const id = `fail-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

    const record = {
      id,
      prId: input.prId,
      checkName: input.checkName,
      checkType: input.checkType,
      status: input.status,
      message: input.message,
      rawOutput: input.rawOutput ?? null,
      fixableType: input.fixableType ?? null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    }

    await this.db.insert(schema.ciFailures).values(record)

    return record
  }

  async findUnresolved(prId: string) {
    return this.db
      .select()
      .from(schema.ciFailures)
      .where(
        and(
          eq(schema.ciFailures.prId, prId),
          isNull(schema.ciFailures.resolvedAt)
        )
      )
      .all()
  }

  async markResolved(id: string) {
    await this.db
      .update(schema.ciFailures)
      .set({ resolvedAt: new Date().toISOString() })
      .where(eq(schema.ciFailures.id, id))
  }
}

// ============================================================================
// FixAttemptRepository
// ============================================================================

export class FixAttemptRepository {
  constructor(private db: BetterSQLite3Database<typeof schema>) {}

  async create(input: CreateFixAttemptInput) {
    const id = `fix-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

    const record = {
      id,
      failureId: input.failureId,
      agentId: input.agentId,
      attemptNumber: input.attemptNumber,
      strategyType: input.strategyType,
      commandsExecuted: input.commandsExecuted ? JSON.stringify(input.commandsExecuted) : null,
      filesChanged: input.filesChanged ? JSON.stringify(input.filesChanged) : null,
      success: input.success ? 1 : 0,
      errorMessage: input.errorMessage ?? null,
      commitSha: input.commitSha ?? null,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    }

    await this.db.insert(schema.fixAttempts).values(record)

    return {
      ...record,
      success: Boolean(record.success),
      commandsExecuted: input.commandsExecuted ?? null,
      filesChanged: input.filesChanged ?? null,
    }
  }

  async listByFailure(failureId: string) {
    const results = await this.db
      .select()
      .from(schema.fixAttempts)
      .where(eq(schema.fixAttempts.failureId, failureId))
      .orderBy(schema.fixAttempts.attemptNumber)
      .all()

    return results.map((r) => ({
      ...r,
      success: Boolean(r.success),
      commandsExecuted: r.commandsExecuted ? JSON.parse(r.commandsExecuted) : null,
      filesChanged: r.filesChanged ? JSON.parse(r.filesChanged) : null,
    }))
  }

  async getSuccessRate(agentId: string): Promise<number> {
    const results = await this.db
      .select({
        success: schema.fixAttempts.success,
      })
      .from(schema.fixAttempts)
      .where(eq(schema.fixAttempts.agentId, agentId))
      .all()

    if (results.length === 0) return 0

    // Handle both boolean and integer (0/1) return types from SQLite
    const successCount = results.filter((r) => r.success === true || r.success === 1).length
    return Math.round((successCount / results.length) * 100) / 100
  }
}

// ============================================================================
// AgentActivityRepository
// ============================================================================

export class AgentActivityRepository {
  constructor(private db: BetterSQLite3Database<typeof schema>) {}

  async log(input: CreateAgentActivityInput) {
    const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

    const record = {
      id,
      agentId: input.agentId,
      activityType: input.activityType,
      prId: input.prId ?? null,
      taskId: input.taskId ?? null,
      details: input.details ? JSON.stringify(input.details) : null,
      createdAt: new Date().toISOString(),
    }

    await this.db.insert(schema.agentActivities).values(record)

    return {
      ...record,
      details: input.details ?? null,
    }
  }

  async findByAgent(agentId: string) {
    return this.db
      .select()
      .from(schema.agentActivities)
      .where(eq(schema.agentActivities.agentId, agentId))
      .orderBy(desc(schema.agentActivities.createdAt))
      .all()
  }

  async findByPR(prId: string) {
    return this.db
      .select()
      .from(schema.agentActivities)
      .where(eq(schema.agentActivities.prId, prId))
      .orderBy(desc(schema.agentActivities.createdAt))
      .all()
  }
}
