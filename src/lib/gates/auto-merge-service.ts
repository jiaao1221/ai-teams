import { Octokit } from '@octokit/rest';

export interface MergeabilityResult {
  canMerge: boolean;
  reason: string | null;
  shouldWait?: boolean;
}

export interface MergeResult {
  success: boolean;
  sha?: string;
  error?: string;
}

export interface WorkflowContinuationResult {
  success: boolean;
  error?: string;
}

export interface MergeContext {
  sha: string;
  prNumber: number;
}

export interface AutoMergeConfig {
  enabled: boolean;
  method?: 'merge' | 'squash' | 'rebase';
}

export interface CheckRunCompletionResult {
  merged: boolean;
  sha?: string;
  reason?: string;
}

export class AutoMergeService {
  constructor(private octokit: Octokit) {}

  /**
   * Evaluate if a PR can be merged based on checks and state
   */
  async evaluateMergeability(
    owner: string,
    repo: string,
    pullNumber: number
  ): Promise<MergeabilityResult> {
    // Get PR details
    const { data: pr } = await this.octokit.rest.pulls.get({
      owner,
      repo,
      pull_number: pullNumber,
    });

    // Check for merge conflicts
    if (!pr.mergeable) {
      return {
        canMerge: false,
        reason: 'PR has merge conflicts that need to be resolved',
      };
    }

    // Check mergeable state
    if (pr.mergeable_state === 'dirty') {
      return {
        canMerge: false,
        reason: 'PR has merge conflicts',
      };
    }

    // Get check runs for the PR head
    const { data: checks } = await this.octokit.rest.checks.listForRef({
      owner,
      repo,
      ref: pr.head.sha,
    });

    // Check if any required checks are still running
    const runningChecks = checks.check_runs.filter(
      (check) => check.status !== 'completed'
    );

    if (runningChecks.length > 0) {
      return {
        canMerge: false,
        reason: `Checks still running: ${runningChecks.map((c) => c.name).join(', ')}`,
        shouldWait: true,
      };
    }

    // Check if any required checks failed
    const failedChecks = checks.check_runs.filter(
      (check) => check.conclusion !== 'success' && check.conclusion !== 'skipped'
    );

    if (failedChecks.length > 0) {
      return {
        canMerge: false,
        reason: `Required checks failed: ${failedChecks.map((c) => c.name).join(', ')}`,
      };
    }

    return {
      canMerge: true,
      reason: null,
    };
  }

  /**
   * Perform the actual merge
   */
  async performMerge(
    owner: string,
    repo: string,
    pullNumber: number,
    method: 'merge' | 'squash' | 'rebase' = 'squash'
  ): Promise<MergeResult> {
    try {
      const { data: mergeResult } = await this.octokit.rest.pulls.merge({
        owner,
        repo,
        pull_number: pullNumber,
        merge_method: method,
      });

      return {
        success: true,
        sha: mergeResult.sha,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Merge failed',
      };
    }
  }

  /**
   * Continue workflow after successful merge
   */
  async continueWorkflowAfterMerge(
    projectId: string,
    workflowId: string,
    mergeContext: MergeContext,
    triggerWorkflow: (params: {
      projectId: string;
      workflowId: string;
      resumeFrom: string;
      context: {
        mergeCommit: string;
        mergedPR: number;
        trigger: string;
      };
    }) => Promise<{ success: boolean }>
  ): Promise<WorkflowContinuationResult> {
    try {
      await triggerWorkflow({
        projectId,
        workflowId,
        resumeFrom: 'delivery',
        context: {
          mergeCommit: mergeContext.sha,
          mergedPR: mergeContext.prNumber,
          trigger: 'auto-merge-complete',
        },
      });

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Workflow continuation failed',
      };
    }
  }

  /**
   * Process check run completion and auto-merge if enabled
   */
  async processCheckRunCompletion(
    owner: string,
    repo: string,
    pullNumber: number,
    config: AutoMergeConfig
  ): Promise<CheckRunCompletionResult> {
    // Check if auto-merge is enabled
    if (!config.enabled) {
      return {
        merged: false,
        reason: 'Auto-merge not enabled',
      };
    }

    // Evaluate mergeability
    const mergeability = await this.evaluateMergeability(owner, repo, pullNumber);

    if (!mergeability.canMerge) {
      return {
        merged: false,
        reason: mergeability.reason || 'Cannot merge',
      };
    }

    // Perform merge
    const mergeResult = await this.performMerge(
      owner,
      repo,
      pullNumber,
      config.method || 'squash'
    );

    if (!mergeResult.success) {
      return {
        merged: false,
        reason: mergeResult.error || 'Merge failed',
      };
    }

    return {
      merged: true,
      sha: mergeResult.sha,
    };
  }
}
