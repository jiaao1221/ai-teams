import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AutoMergeService } from '@/lib/gates/auto-merge-service';
import { Octokit } from 'octokit';

describe('AutoMergeService', () => {
  let service: AutoMergeService;
  let mockOctokit: any;

  beforeEach(() => {
    mockOctokit = {
      rest: {
        pulls: {
          get: vi.fn(),
          merge: vi.fn(),
        },
        repos: {
          getBranchProtection: vi.fn(),
        },
        checks: {
          listForRef: vi.fn(),
        },
      },
    };
    service = new AutoMergeService(mockOctokit as unknown as Octokit);
  });

  describe('evaluateMergeability', () => {
    it('should return mergeable when all checks pass', async () => {
      mockOctokit.rest.pulls.get.mockResolvedValue({
        data: {
          number: 1,
          mergeable: true,
          mergeable_state: 'clean',
          head: { sha: 'abc123' },
        },
      });

      mockOctokit.rest.checks.listForRef.mockResolvedValue({
        data: {
          check_runs: [
            { name: 'CI', conclusion: 'success', status: 'completed' },
          ],
        },
      });

      const result = await service.evaluateMergeability('owner', 'repo', 1);

      expect(result.canMerge).toBe(true);
      expect(result.reason).toBeNull();
    });

    it('should not merge when PR is not mergeable', async () => {
      mockOctokit.rest.pulls.get.mockResolvedValue({
        data: {
          number: 1,
          mergeable: false,
          mergeable_state: 'dirty',
          head: { sha: 'abc123' },
        },
      });

      const result = await service.evaluateMergeability('owner', 'repo', 1);

      expect(result.canMerge).toBe(false);
      expect(result.reason).toContain('merge conflicts');
    });

    it('should not merge when required checks fail', async () => {
      mockOctokit.rest.pulls.get.mockResolvedValue({
        data: {
          number: 1,
          mergeable: true,
          mergeable_state: 'blocked',
          head: { sha: 'abc123' },
        },
      });

      mockOctokit.rest.checks.listForRef.mockResolvedValue({
        data: {
          check_runs: [
            { name: 'CI', conclusion: 'failure', status: 'completed' },
          ],
        },
      });

      const result = await service.evaluateMergeability('owner', 'repo', 1);

      expect(result.canMerge).toBe(false);
      expect(result.reason).toContain('checks failed');
    });

    it('should wait when checks are still running', async () => {
      mockOctokit.rest.pulls.get.mockResolvedValue({
        data: {
          number: 1,
          mergeable: true,
          mergeable_state: 'blocked',
          head: { sha: 'abc123' },
        },
      });

      mockOctokit.rest.checks.listForRef.mockResolvedValue({
        data: {
          check_runs: [
            { name: 'CI', conclusion: null, status: 'in_progress' },
          ],
        },
      });

      const result = await service.evaluateMergeability('owner', 'repo', 1);

      expect(result.canMerge).toBe(false);
      expect(result.reason).toContain('Checks still running');
      expect(result.shouldWait).toBe(true);
    });
  });

  describe('performMerge', () => {
    it('should merge PR with squash method', async () => {
      mockOctokit.rest.pulls.merge.mockResolvedValue({
        data: {
          sha: 'merge-commit-sha',
          merged: true,
          message: 'Pull Request successfully merged',
        },
      });

      const result = await service.performMerge('owner', 'repo', 1, 'squash');

      expect(result.success).toBe(true);
      expect(result.sha).toBe('merge-commit-sha');
      expect(mockOctokit.rest.pulls.merge).toHaveBeenCalledWith({
        owner: 'owner',
        repo: 'repo',
        pull_number: 1,
        merge_method: 'squash',
      });
    });

    it('should handle merge failure', async () => {
      mockOctokit.rest.pulls.merge.mockRejectedValue(
        new Error('Merge conflict detected')
      );

      const result = await service.performMerge('owner', 'repo', 1, 'merge');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Merge conflict detected');
    });

    it('should support different merge methods', async () => {
      mockOctokit.rest.pulls.merge.mockResolvedValue({
        data: { sha: 'abc', merged: true, message: 'Merged' },
      });

      await service.performMerge('owner', 'repo', 1, 'rebase');

      expect(mockOctokit.rest.pulls.merge).toHaveBeenCalledWith(
        expect.objectContaining({ merge_method: 'rebase' })
      );
    });
  });

  describe('continueWorkflowAfterMerge', () => {
    it('should trigger workflow continuation', async () => {
      const triggerWorkflow = vi.fn().mockResolvedValue({ success: true });

      const result = await service.continueWorkflowAfterMerge(
        'project-123',
        'workflow-456',
        {
          sha: 'merge-commit-sha',
          prNumber: 1,
        },
        triggerWorkflow
      );

      expect(triggerWorkflow).toHaveBeenCalledWith({
        projectId: 'project-123',
        workflowId: 'workflow-456',
        resumeFrom: 'delivery',
        context: {
          mergeCommit: 'merge-commit-sha',
          mergedPR: 1,
          trigger: 'auto-merge-complete',
        },
      });
      expect(result.success).toBe(true);
    });

    it('should handle workflow trigger failure', async () => {
      const triggerWorkflow = vi.fn().mockRejectedValue(new Error('API Error'));

      const result = await service.continueWorkflowAfterMerge(
        'project-123',
        'workflow-456',
        { sha: 'abc', prNumber: 1 },
        triggerWorkflow
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('API Error');
    });
  });

  describe('processCheckRunCompletion', () => {
    it('should auto-merge when all checks pass and auto-merge enabled', async () => {
      vi.spyOn(service, 'evaluateMergeability').mockResolvedValue({
        canMerge: true,
        reason: null,
      });
      vi.spyOn(service, 'performMerge').mockResolvedValue({
        success: true,
        sha: 'merge-sha',
      });

      const result = await service.processCheckRunCompletion(
        'owner',
        'repo',
        1,
        { enabled: true, method: 'squash' }
      );

      expect(result.merged).toBe(true);
      expect(result.sha).toBe('merge-sha');
    });

    it('should not auto-merge when disabled', async () => {
      const result = await service.processCheckRunCompletion(
        'owner',
        'repo',
        1,
        { enabled: false }
      );

      expect(result.merged).toBe(false);
      expect(result.reason).toBe('Auto-merge not enabled');
    });

    it('should not auto-merge when checks fail', async () => {
      vi.spyOn(service, 'evaluateMergeability').mockResolvedValue({
        canMerge: false,
        reason: 'Required checks failed',
      });

      const result = await service.processCheckRunCompletion(
        'owner',
        'repo',
        1,
        { enabled: true, method: 'squash' }
      );

      expect(result.merged).toBe(false);
      expect(result.reason).toBe('Required checks failed');
    });
  });
});
