/**
 * Code Submission System - Database Repositories Tests (TDD)
 *
 * Test-driven development for persistent storage layer
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { eq, and } from 'drizzle-orm'
import { sql } from 'drizzle-orm'
import * as schema from '../../src/lib/db/schema'
import {
  PullRequestRepository,
  CIFailureRepository,
  FixAttemptRepository,
  AgentActivityRepository,
} from '../../src/lib/db/repositories/code-submission'
import type { CreatePRInput, CreateCIFailureInput, CreateFixAttemptInput } from '../../src/lib/db/repositories/code-submission'

describe('Code Submission Repositories', () => {
  let db: ReturnType<typeof drizzle>
  let sqlite: Database.Database
  let prRepo: PullRequestRepository
  let ciFailureRepo: CIFailureRepository
  let fixAttemptRepo: FixAttemptRepository
  let activityRepo: AgentActivityRepository

  beforeEach(async () => {
    // Create in-memory database for testing
    sqlite = new Database(':memory:')
    db = drizzle(sqlite, { schema })

    // Create tables manually for testing (since we're not running migrations)
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS git_providers (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        api_base_url TEXT,
        webhook_secret TEXT,
        auth_config TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS pull_requests (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        provider_id TEXT NOT NULL,
        pr_number INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        branch TEXT NOT NULL,
        base_branch TEXT NOT NULL DEFAULT 'main',
        author_agent_id TEXT,
        status TEXT NOT NULL,
        risk_level TEXT,
        head_sha TEXT NOT NULL,
        base_sha TEXT NOT NULL,
        merge_commit_sha TEXT,
        required_approvals INTEGER DEFAULT 1,
        current_approvals INTEGER DEFAULT 0,
        is_draft INTEGER DEFAULT 0,
        metadata TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        merged_at TEXT,
        closed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS pr_changes (
        id TEXT PRIMARY KEY,
        pr_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        change_type TEXT NOT NULL,
        additions INTEGER DEFAULT 0,
        deletions INTEGER DEFAULT 0,
        patch TEXT
      );

      CREATE TABLE IF NOT EXISTS pr_approvals (
        id TEXT PRIMARY KEY,
        pr_id TEXT NOT NULL,
        reviewer TEXT NOT NULL,
        reviewer_type TEXT,
        action TEXT NOT NULL,
        comment TEXT,
        bypass_reason TEXT,
        incident_id TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS ci_failures (
        id TEXT PRIMARY KEY,
        pr_id TEXT NOT NULL,
        check_name TEXT NOT NULL,
        check_type TEXT NOT NULL,
        status TEXT NOT NULL,
        message TEXT NOT NULL,
        raw_output TEXT,
        fixable_type TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        resolved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS fix_attempts (
        id TEXT PRIMARY KEY,
        failure_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        attempt_number INTEGER NOT NULL,
        strategy_type TEXT NOT NULL,
        commands_executed TEXT,
        files_changed TEXT,
        success INTEGER NOT NULL,
        error_message TEXT,
        commit_sha TEXT,
        started_at TEXT DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS agent_activities (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        activity_type TEXT NOT NULL,
        pr_id TEXT,
        task_id TEXT,
        details TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS coordinator_tasks (
        id TEXT PRIMARY KEY,
        pr_id TEXT NOT NULL,
        state TEXT NOT NULL,
        failure_type TEXT,
        assigned_agent_id TEXT,
        retry_count INTEGER DEFAULT 0,
        max_retries INTEGER DEFAULT 3,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        resolved_at TEXT
      );
    `)

    prRepo = new PullRequestRepository(db)
    ciFailureRepo = new CIFailureRepository(db)
    fixAttemptRepo = new FixAttemptRepository(db)
    activityRepo = new AgentActivityRepository(db)
  })

  afterEach(() => {
    sqlite.close()
  })

  describe('Stage 1: PullRequestRepository', () => {
    it('should create a pull request', async () => {
      // Arrange
      const input: CreatePRInput = {
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 123,
        title: 'Feature: Add login',
        description: 'Implements user login',
        branch: 'feature-login',
        baseBranch: 'main',
        authorAgentId: 'agent-001',
        headSha: 'abc123',
        baseSha: 'def456',
        status: 'awaiting_checks',
        riskLevel: 'medium',
      }

      // Act
      const pr = await prRepo.create(input)

      // Assert
      expect(pr.id).toBeDefined()
      expect(pr.prNumber).toBe(123)
      expect(pr.title).toBe('Feature: Add login')
      expect(pr.status).toBe('awaiting_checks')
      expect(pr.createdAt).toBeDefined()
    })

    it('should find PR by id', async () => {
      // Arrange
      const created = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 124,
        title: 'Fix bug',
        branch: 'fix-bug',
        headSha: 'abc124',
        baseSha: 'def456',
        status: 'awaiting_checks',
      })

      // Act
      const found = await prRepo.findById(created.id)

      // Assert
      expect(found).not.toBeNull()
      expect(found!.id).toBe(created.id)
      expect(found!.title).toBe('Fix bug')
    })

    it('should find PR by project and number', async () => {
      // Arrange
      await prRepo.create({
        projectId: 'proj-002',
        providerId: 'github-001',
        prNumber: 100,
        title: 'Test PR',
        branch: 'test',
        headSha: 'sha100',
        baseSha: 'base100',
        status: 'awaiting_checks',
      })

      // Act
      const found = await prRepo.findByNumber('proj-002', 100)

      // Assert
      expect(found).not.toBeNull()
      expect(found!.prNumber).toBe(100)
    })

    it('should update PR status', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 125,
        title: 'Test',
        branch: 'test',
        headSha: 'abc',
        baseSha: 'def',
        status: 'awaiting_checks',
      })

      // Act
      await new Promise((r) => setTimeout(r, 10)) // Small delay for timestamp change
      await prRepo.updateStatus(pr.id, 'ci_failed')
      const updated = await prRepo.findById(pr.id)

      // Assert
      expect(updated!.status).toBe('ci_failed')
      expect(updated!.updatedAt).not.toBe(pr.updatedAt)
    })

    it('should list PRs by status', async () => {
      // Arrange
      await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 200,
        title: 'PR 1',
        branch: 'branch1',
        headSha: 'sha1',
        baseSha: 'base',
        status: 'awaiting_checks',
      })
      await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 201,
        title: 'PR 2',
        branch: 'branch2',
        headSha: 'sha2',
        baseSha: 'base',
        status: 'checks_failed',
      })
      await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 202,
        title: 'PR 3',
        branch: 'branch3',
        headSha: 'sha3',
        baseSha: 'base',
        status: 'awaiting_checks',
      })

      // Act
      const awaiting = await prRepo.listByStatus('proj-001', ['awaiting_checks'])

      // Assert
      expect(awaiting).toHaveLength(2)
      expect(awaiting.every((p) => p.status === 'awaiting_checks')).toBe(true)
    })

    it('should list PRs needing attention', async () => {
      // Arrange - Create PRs in various states
      await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 300,
        title: 'Needs fix',
        branch: 'fix',
        headSha: 'sha',
        baseSha: 'base',
        status: 'checks_failed',
      })
      await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 301,
        title: 'Needs review',
        branch: 'review',
        headSha: 'sha',
        baseSha: 'base',
        status: 'awaiting_review',
      })
      await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 302,
        title: 'Merged',
        branch: 'merged',
        headSha: 'sha',
        baseSha: 'base',
        status: 'merged',
      })

      // Act
      const needingAttention = await prRepo.listNeedingAttention('proj-001')

      // Assert
      expect(needingAttention).toHaveLength(2)
      expect(needingAttention.map((p) => p.status)).toContain('checks_failed')
      expect(needingAttention.map((p) => p.status)).toContain('awaiting_review')
    })
  })

  describe('Stage 2: CIFailureRepository', () => {
    it('should create a CI failure record', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 400,
        title: 'Test',
        branch: 'test',
        headSha: 'sha',
        baseSha: 'base',
        status: 'checks_failed',
      })

      const input: CreateCIFailureInput = {
        prId: pr.id,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Found 3 lint errors',
        rawOutput: 'src/a.ts:10:5 error...',
        fixableType: 'auto',
      }

      // Act
      const failure = await ciFailureRepo.create(input)

      // Assert
      expect(failure.id).toBeDefined()
      expect(failure.checkName).toBe('ESLint')
      expect(failure.fixableType).toBe('auto')
    })

    it('should find unresolved failures for a PR', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 401,
        title: 'Test',
        branch: 'test',
        headSha: 'sha',
        baseSha: 'base',
        status: 'checks_failed',
      })

      await ciFailureRepo.create({
        prId: pr.id,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Lint errors',
        fixableType: 'auto',
      })
      await ciFailureRepo.create({
        prId: pr.id,
        checkName: 'Tests',
        checkType: 'test',
        status: 'completed',
        message: 'Test failed',
        fixableType: 'manual',
      })

      // Act
      const unresolved = await ciFailureRepo.findUnresolved(pr.id)

      // Assert
      expect(unresolved).toHaveLength(2)
    })

    it('should mark failure as resolved', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 402,
        title: 'Test',
        branch: 'test',
        headSha: 'sha',
        baseSha: 'base',
        status: 'checks_failed',
      })
      const failure = await ciFailureRepo.create({
        prId: pr.id,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Lint errors',
        fixableType: 'auto',
      })

      // Act
      await ciFailureRepo.markResolved(failure.id)
      const unresolved = await ciFailureRepo.findUnresolved(pr.id)

      // Assert
      expect(unresolved).toHaveLength(0)
    })
  })

  describe('Stage 3: FixAttemptRepository', () => {
    it('should create a fix attempt', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 500,
        title: 'Test',
        branch: 'test',
        headSha: 'sha',
        baseSha: 'base',
        status: 'checks_failed',
      })
      const failure = await ciFailureRepo.create({
        prId: pr.id,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Lint errors',
        fixableType: 'auto',
      })

      const input: CreateFixAttemptInput = {
        failureId: failure.id,
        agentId: 'agent-001',
        attemptNumber: 1,
        strategyType: 'lint',
        commandsExecuted: ['npm run lint:fix'],
        filesChanged: ['src/a.ts'],
        success: true,
        commitSha: 'fix-abc123',
      }

      // Act
      const attempt = await fixAttemptRepo.create(input)

      // Assert
      expect(attempt.id).toBeDefined()
      expect(attempt.success).toBe(true)
      expect(attempt.commitSha).toBe('fix-abc123')
    })

    it('should list attempts by failure', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 501,
        title: 'Test',
        branch: 'test',
        headSha: 'sha',
        baseSha: 'base',
        status: 'checks_failed',
      })
      const failure = await ciFailureRepo.create({
        prId: pr.id,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Lint errors',
        fixableType: 'auto',
      })

      await fixAttemptRepo.create({
        failureId: failure.id,
        agentId: 'agent-001',
        attemptNumber: 1,
        strategyType: 'lint',
        success: false,
        errorMessage: 'Still has errors',
      })
      await fixAttemptRepo.create({
        failureId: failure.id,
        agentId: 'agent-001',
        attemptNumber: 2,
        strategyType: 'lint',
        success: true,
      })

      // Act
      const attempts = await fixAttemptRepo.listByFailure(failure.id)

      // Assert
      expect(attempts).toHaveLength(2)
      expect(attempts[0].attemptNumber).toBe(1)
      expect(attempts[1].attemptNumber).toBe(2)
    })

    it('should calculate success rate for agent', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 502,
        title: 'Test',
        branch: 'test',
        headSha: 'sha',
        baseSha: 'base',
        status: 'checks_failed',
      })
      const failure = await ciFailureRepo.create({
        prId: pr.id,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Lint errors',
        fixableType: 'auto',
      })

      // 3 attempts: 2 success, 1 failure = 66.67%
      await fixAttemptRepo.create({
        failureId: failure.id,
        agentId: 'agent-002',
        attemptNumber: 1,
        strategyType: 'lint',
        success: true,
      })
      await fixAttemptRepo.create({
        failureId: failure.id,
        agentId: 'agent-002',
        attemptNumber: 2,
        strategyType: 'lint',
        success: false,
      })
      await fixAttemptRepo.create({
        failureId: failure.id,
        agentId: 'agent-002',
        attemptNumber: 3,
        strategyType: 'lint',
        success: true,
      })

      // Act
      const rate = await fixAttemptRepo.getSuccessRate('agent-002')

      // Assert
      expect(rate).toBeCloseTo(0.67, 1)
    })
  })

  describe('Stage 4: AgentActivityRepository', () => {
    it('should log agent activity', async () => {
      // Act
      const activity = await activityRepo.log({
        agentId: 'agent-001',
        activityType: 'task_assigned',
        details: { taskId: 'task-123' },
      })

      // Assert
      expect(activity.id).toBeDefined()
      expect(activity.activityType).toBe('task_assigned')
      expect(activity.agentId).toBe('agent-001')
    })

    it('should find activities by agent', async () => {
      // Arrange
      await activityRepo.log({ agentId: 'agent-003', activityType: 'task_started' })
      await activityRepo.log({ agentId: 'agent-003', activityType: 'fix_applied' })
      await activityRepo.log({ agentId: 'agent-004', activityType: 'task_started' })

      // Act
      const activities = await activityRepo.findByAgent('agent-003')

      // Assert
      expect(activities).toHaveLength(2)
    })

    it('should find activities by PR', async () => {
      // Arrange
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 600,
        title: 'Test',
        branch: 'test',
        headSha: 'sha',
        baseSha: 'base',
        status: 'awaiting_checks',
      })

      await activityRepo.log({
        agentId: 'agent-001',
        activityType: 'pr_created',
        prId: pr.id,
      })
      await activityRepo.log({
        agentId: 'agent-002',
        activityType: 'fix_applied',
        prId: pr.id,
      })

      // Act
      const activities = await activityRepo.findByPR(pr.id)

      // Assert
      expect(activities).toHaveLength(2)
    })
  })

  describe('Integration: Complete Flow', () => {
    it('should track complete PR lifecycle', async () => {
      // 1. Create PR
      const pr = await prRepo.create({
        projectId: 'proj-001',
        providerId: 'github-001',
        prNumber: 700,
        title: 'Feature X',
        branch: 'feature-x',
        headSha: 'abc700',
        baseSha: 'base700',
        status: 'awaiting_checks',
        authorAgentId: 'agent-001',
      })

      // 2. Log agent activity
      await activityRepo.log({
        agentId: 'agent-001',
        activityType: 'pr_created',
        prId: pr.id,
      })

      // 3. CI fails
      await prRepo.updateStatus(pr.id, 'checks_failed')
      const failure = await ciFailureRepo.create({
        prId: pr.id,
        checkName: 'ESLint',
        checkType: 'lint',
        status: 'completed',
        message: 'Lint errors found',
        fixableType: 'auto',
      })

      // 4. Agent attempts fix
      await activityRepo.log({
        agentId: 'agent-002',
        activityType: 'fix_applied',
        prId: pr.id,
      })
      const attempt = await fixAttemptRepo.create({
        failureId: failure.id,
        agentId: 'agent-002',
        attemptNumber: 1,
        strategyType: 'lint',
        commandsExecuted: ['npm run lint:fix'],
        filesChanged: ['src/a.ts'],
        success: true,
        commitSha: 'fix-700',
      })

      // 5. Mark failure resolved
      await ciFailureRepo.markResolved(failure.id)
      await prRepo.updateStatus(pr.id, 'awaiting_review')

      // Verify
      const finalPr = await prRepo.findById(pr.id)
      expect(finalPr!.status).toBe('awaiting_review')

      const unresolved = await ciFailureRepo.findUnresolved(pr.id)
      expect(unresolved).toHaveLength(0)

      const activities = await activityRepo.findByPR(pr.id)
      expect(activities).toHaveLength(2)
    })
  })
})
