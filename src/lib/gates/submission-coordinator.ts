/**
 * Submission Coordinator
 *
 * Central orchestrator for the agent-driven code submission system.
 * Coordinates PR creation, CI monitoring, auto-fix dispatch, and approval workflow.
 */

import type { GitProvider, CICheck } from './git-provider';
import type {
  CreatePRInput,
  PRStatus,
  CreateCIFailureInput,
  CreateFixAttemptInput,
} from '../db/repositories/code-submission';
import type { WebhookPayload } from './github-webhook-handler';

// Repository interfaces (subset for type safety)
interface PullRequestRepository {
  create(input: CreatePRInput): Promise<{ id: string; prNumber: number; status: string }>;
  findById(id: string): Promise<{ id: string; prNumber: number; status: string; currentApprovals?: number; requiredApprovals?: number } | null>;
  updateStatus(id: string, status: PRStatus): Promise<void>;
  listNeedingAttention(projectId: string): Promise<Array<{ id: string; prNumber: number; status: string }>>;
}

interface CIFailureRepository {
  create(input: CreateCIFailureInput): Promise<{ id: string }>;
  findUnresolved(prId: string): Promise<Array<{ id: string; prId: string; checkName: string; checkType: string; fixableType?: string }>>;
  markResolved(id: string): Promise<void>;
}

interface FixAttemptRepository {
  create(input: CreateFixAttemptInput): Promise<{ id: string }>;
  listByFailure(failureId: string): Promise<Array<{ attemptNumber: number }>>;
}

interface CoordinatorTaskRepository {
  create(input: {
    prId: string;
    state: string;
    failureType?: string;
    assignedAgentId?: string;
    maxRetries?: number;
  }): Promise<{ id: string }>;
  update(id: string, updates: unknown): Promise<void>;
  findByPR(prId: string): Promise<unknown[]>;
}

interface AgentActivityRepository {
  log(input: {
    agentId: string;
    activityType: string;
    prId?: string;
    taskId?: string;
    details?: Record<string, unknown>;
  }): Promise<{ id: string }>;
}

interface Repositories {
  pullRequest: PullRequestRepository;
  ciFailure: CIFailureRepository;
  fixAttempt: FixAttemptRepository;
  coordinatorTask: CoordinatorTaskRepository;
  agentActivity: AgentActivityRepository;
}

interface CreatePRParams {
  projectId: string;
  title: string;
  body?: string;
  branch: string;
  baseBranch?: string;
  draft?: boolean;
  authorAgentId?: string;
}

interface FixResult {
  assigned: boolean;
  agentId?: string;
  taskId?: string;
  escalated?: boolean;
  reason?: string;
}

interface FixCompletion {
  success: boolean;
  commitSha?: string;
  error?: string;
}

export class SubmissionCoordinator {
  constructor(
    private gitProvider: GitProvider,
    private repos: Repositories
  ) {}

  /**
   * Check if git provider is available
   */
  hasGitProvider(): boolean {
    return !!this.gitProvider;
  }

  /**
   * Merge PR via git provider
   */
  async mergePR(prNumber: number, options: { method?: 'squash' | 'merge' | 'rebase'; commitTitle?: string }): Promise<void> {
    await this.gitProvider.mergePR(prNumber, options);
  }

  /**
   * Create a new PR and track it in the database
   */
  async createPR(params: CreatePRParams): Promise<{ id: string; prNumber: number }> {
    // 1. Create PR via Git provider
    const gitPR = await this.gitProvider.createPR({
      title: params.title,
      body: params.body || '',
      head: params.branch,
      base: params.baseBranch || 'main',
      draft: params.draft,
    });

    // 2. Store in database
    const pr = await this.repos.pullRequest.create({
      projectId: params.projectId,
      providerId: 'github', // TODO: make configurable
      prNumber: gitPR.number,
      title: params.title,
      description: params.body,
      branch: params.branch,
      baseBranch: params.baseBranch || 'main',
      authorAgentId: params.authorAgentId,
      headSha: gitPR.head.sha,
      baseSha: gitPR.base.sha,
      status: 'awaiting_checks',
    });

    // 3. Log activity
    if (params.authorAgentId) {
      await this.repos.agentActivity.log({
        agentId: params.authorAgentId,
        activityType: 'pr_created',
        prId: pr.id,
      });
    }

    return { id: pr.id, prNumber: gitPR.number };
  }

  /**
   * Check CI status for a PR and handle failures
   */
  async checkCIStatus(prId: string): Promise<void> {
    const pr = await this.repos.pullRequest.findById(prId);
    if (!pr) throw new Error(`PR ${prId} not found`);

    // Get CI checks from Git provider
    const checks = await this.gitProvider.getCIChecks(pr.prNumber);

    // Analyze checks
    const failedChecks = checks.filter(
      (c): c is CICheck & { conclusion: 'failure' | 'timed_out' } =>
        c.conclusion === 'failure' || c.conclusion === 'timed_out'
    );

    if (failedChecks.length > 0) {
      // Create failure records
      for (const check of failedChecks) {
        await this.repos.ciFailure.create({
          prId,
          checkName: check.name,
          checkType: this.classifyCheckType(check.name),
          status: check.status,
          message: check.output || `${check.name} failed`,
          fixableType: this.assessFixability(check.name),
        });
      }

      // Update PR status
      await this.repos.pullRequest.updateStatus(prId, 'checks_failed');
    } else {
      // All checks passed
      const allCompleted = checks.every((c) => c.status === 'completed');
      if (allCompleted || checks.length === 0) {
        await this.repos.pullRequest.updateStatus(prId, 'awaiting_review');
      }
    }
  }

  /**
   * Dispatch fix task to an available agent
   */
  async dispatchFix(
    prId: string,
    availableAgents: Array<{ id: string; capabilities: string[] }>
  ): Promise<FixResult> {
    // Get unresolved failures
    const failures = await this.repos.ciFailure.findUnresolved(prId);
    if (failures.length === 0) {
      return { assigned: false, reason: 'no_unresolved_failures' };
    }

    // Check retry count
    for (const failure of failures) {
      const attempts = await this.repos.fixAttempt.listByFailure(failure.id);
      if (attempts.length >= 3) {
        // Max retries exceeded, escalate to human
        await this.repos.agentActivity.log({
          agentId: 'system',
          activityType: 'escalated_to_human',
          prId,
          details: { reason: 'max_retries_exceeded', failureId: failure.id },
        });
        return { assigned: false, escalated: true, reason: 'max_retries_exceeded' };
      }
    }

    // Find suitable agent
    const autoFixableFailures = failures.filter((f) => f.fixableType === 'auto');
    if (autoFixableFailures.length === 0) {
      return { assigned: false, reason: 'no_auto_fixable_failures' };
    }

    // Select agent with matching capabilities
    const requiredCapability = this.getRequiredCapability(autoFixableFailures[0].checkType);
    const selectedAgent = availableAgents.find((a) =>
      a.capabilities.includes(requiredCapability)
    );

    if (!selectedAgent) {
      return { assigned: false, reason: 'no_suitable_agent' };
    }

    // Create coordinator task
    const task = await this.repos.coordinatorTask.create({
      prId,
      state: 'fixing',
      failureType: autoFixableFailures[0].checkType,
      assignedAgentId: selectedAgent.id,
      maxRetries: 3,
    });

    // Log activity
    await this.repos.agentActivity.log({
      agentId: selectedAgent.id,
      activityType: 'task_assigned',
      prId,
      details: { taskId: task.id, failureType: autoFixableFailures[0].checkType },
    });

    return { assigned: true, agentId: selectedAgent.id, taskId: task.id };
  }

  /**
   * Handle fix completion
   */
  async onFixCompleted(prId: string, failureId: string, result: FixCompletion): Promise<void> {
    // Record the attempt
    const attempts = await this.repos.fixAttempt.listByFailure(failureId);
    await this.repos.fixAttempt.create({
      failureId,
      agentId: 'agent-001', // TODO: track current agent
      attemptNumber: attempts.length + 1,
      strategyType: 'lint', // TODO: derive from failure type
      success: result.success,
      commitSha: result.commitSha,
      errorMessage: result.error,
    });

    if (result.success) {
      // Mark failure resolved
      await this.repos.ciFailure.markResolved(failureId);

      // Check if all failures resolved
      const unresolved = await this.repos.ciFailure.findUnresolved(prId);
      if (unresolved.length === 0) {
        // All fixed, move to awaiting review
        await this.repos.pullRequest.updateStatus(prId, 'awaiting_review');
      }
    }
  }

  /**
   * Handle PR approval
   */
  async onApproval(
    prId: string,
    reviewer: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _options: { comment?: string } = {}
  ): Promise<void> {
    const pr = await this.repos.pullRequest.findById(prId);
    if (!pr) return;

    // TODO: Update approval count and check if fully approved
    const newApprovalCount = (pr.currentApprovals || 0) + 1;

    if (newApprovalCount >= (pr.requiredApprovals || 1)) {
      await this.repos.pullRequest.updateStatus(prId, 'approved');
    }
  }

  /**
   * Poll project for PRs needing attention
   */
  async pollProject(projectId: string): Promise<void> {
    const prs = await this.repos.pullRequest.listNeedingAttention(projectId);

    for (const pr of prs) {
      if (pr.status === 'checks_failed') {
        // Attempt to dispatch fixes
        await this.dispatchFix(pr.id, []);
      } else if (pr.status === 'awaiting_checks') {
        // Check CI status
        await this.checkCIStatus(pr.id);
      }
    }
  }

  /**
   * Classify CI check type
   */
  private classifyCheckType(checkName: string): CreateCIFailureInput['checkType'] {
    const name = checkName.toLowerCase();
    if (name.includes('lint') || name.includes('eslint')) return 'lint';
    if (name.includes('format') || name.includes('prettier')) return 'format';
    if (name.includes('test')) return 'test';
    if (name.includes('build')) return 'build';
    if (name.includes('security')) return 'security';
    return 'other';
  }

  /**
   * Assess if failure is auto-fixable
   */
  private assessFixability(checkName: string): CreateCIFailureInput['fixableType'] {
    const name = checkName.toLowerCase();
    if (name.includes('lint') || name.includes('format')) return 'auto';
    if (name.includes('test')) return 'manual';
    return 'unknown';
  }

  /**
   * Get required agent capability for fix
   */
  private getRequiredCapability(checkType: string): string {
    switch (checkType) {
      case 'lint':
        return 'lint';
      case 'format':
        return 'format';
      case 'test':
        return 'testing';
      case 'build':
        return 'build';
      default:
        return 'general';
    }
  }

  /**
   * Handle check_run.completed webhook event
   */
  async handleCheckRunCompleted(payload: WebhookPayload): Promise<void> {
    console.log(`[SubmissionCoordinator] Check run completed: ${payload.check_run?.conclusion}`);
    // TODO: Implement CI failure handling
  }

  /**
   * Handle pull_request webhook event
   */
  async handlePullRequestEvent(action: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _payload: WebhookPayload
  ): Promise<void> {
    console.log(`[SubmissionCoordinator] PR event: ${action}`);
    // TODO: Implement PR event handling
  }

  /**
   * Handle pull_request_review webhook event
   */
  async handlePullRequestReview(data: {
    state: string;
    reviewer?: string;
    prId?: number;
    prNumber?: number;
    reviewId?: number;
    comment?: string;
    shouldMerge?: boolean;
  }): Promise<void> {
    console.log(`[SubmissionCoordinator] PR review: ${data.state}`);
    // TODO: Implement review handling
  }

  /**
   * Handle pull_request.closed webhook event
   */
  async handlePullRequestClosed(payload: WebhookPayload): Promise<void> {
    console.log(`[SubmissionCoordinator] PR closed: #${payload.pull_request?.number}`);
    // TODO: Implement PR closed handling
  }
}
