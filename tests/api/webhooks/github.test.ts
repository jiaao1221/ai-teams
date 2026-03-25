import { describe, it, expect } from 'vitest';
import { GitHubWebhookHandler } from '@/lib/gates/github-webhook-handler';

describe('GitHubWebhookHandler', () => {
  const handler = new GitHubWebhookHandler('');

  describe('verifySignature', () => {
    it('should return true when no secret configured', () => {
      const payload = '{"action":"opened"}';
      const signature = 'any-signature';
      
      expect(handler.verifySignature(payload, signature)).toBe(true);
    });
  });

  describe('handlePullRequest', () => {
    it('should handle PR opened event', async () => {
      const payload = {
        action: 'opened',
        pull_request: {
          id: 123,
          number: 1,
          title: 'Test PR',
          head: { sha: 'abc123' },
          base: { ref: 'main', sha: 'def456' },
        },
      };

      const result = await handler.handlePullRequest(payload);
      expect(result.success).toBe(true);
    });
  });

  describe('handleCheckRun', () => {
    it('should handle check run completed', async () => {
      const payload = {
        action: 'completed',
        check_run: {
          id: 456,
          name: 'CI Tests',
          status: 'completed',
          conclusion: 'success',
          head_sha: 'abc123',
        },
      };

      const result = await handler.handleCheckRun(payload);
      expect(result.success).toBe(true);
    });
  });

  describe('handlePullRequestReview', () => {
    it('should handle PR approval', async () => {
      const payload = {
        action: 'submitted',
        pull_request: { id: 123, number: 1 },
        review: {
          id: 789,
          state: 'approved',
          user: { login: 'reviewer' },
        },
      };

      const result = await handler.handlePullRequestReview(payload);
      expect(result.success).toBe(true);
    });
  });
});
