import { createHmac } from 'crypto';
import type { SubmissionCoordinator } from './submission-coordinator';

export interface WebhookPayload {
  action: string;
  pull_request?: {
    id: number;
    number: number;
    title: string;
    head: { sha: string };
    base: { ref: string; sha: string };
  };
  check_run?: {
    id: number;
    name: string;
    status: string;
    conclusion: string | null;
    head_sha: string;
  };
  check_suite?: {
    id: number;
    status: string;
    conclusion: string | null;
    head_sha: string;
  };
  review?: {
    id: number;
    state: string;
    user: { login: string };
  };
  repository?: {
    full_name: string;
  };
}

export interface WebhookHeaders {
  'x-hub-signature-256'?: string;
  'x-github-event'?: string;
  'x-github-delivery'?: string;
}

export interface HandlerOptions {
  strict?: boolean;
}

export class GitHubWebhookHandler {
  private webhookSecret: string;
  private coordinator: SubmissionCoordinator;
  private options: HandlerOptions;

  constructor(coordinator: SubmissionCoordinator, secret: string = process.env.GITHUB_WEBHOOK_SECRET || '', options: HandlerOptions = {}) {
    this.coordinator = coordinator;
    this.webhookSecret = secret;
    this.options = options;
  }

  verifySignature(payload: string, signature: string): boolean {
    if (!this.webhookSecret) {
      console.warn('[GitHubWebhook] No webhook secret configured');
      return true;
    }

    const expectedSig = 'sha256=' + createHmac('sha256', this.webhookSecret)
      .update(payload)
      .digest('hex');

    return signature === expectedSig;
  }

  async handleEvent(payload: string, headers: WebhookHeaders): Promise<{ success: boolean; error?: string; ignored?: boolean }> {
    const signature = headers['x-hub-signature-256'];
    const eventType = headers['x-github-event'];

    // In strict mode, require signature even if no secret
    if (this.options.strict && !signature) {
      return { success: false, error: 'Missing signature' };
    }

    // If we have a secret, signature is required
    if (this.webhookSecret && !signature) {
      return { success: false, error: 'Missing signature' };
    }

    // Skip signature verification if no secret and not in strict mode
    if (signature && !this.verifySignature(payload, signature)) {
      return { success: false, error: 'Invalid signature' };
    }

    if (!eventType) {
      return { success: false, error: 'Missing event type' };
    }

    try {
      const data = JSON.parse(payload) as WebhookPayload;

      switch (eventType) {
        case 'check_run': {
          const result = await this.handleCheckRun(data);
          return { success: result.success, ignored: result.ignored };
        }
        case 'pull_request':
          await this.handlePullRequest(data);
          break;
        case 'pull_request_review':
          await this.handlePullRequestReview(data);
          break;
        default:
          console.log(`[GitHubWebhook] Ignoring unsupported event: ${eventType}`);
          return { success: true, ignored: true };
      }

      return { success: true };
    } catch (error) {
      console.error('[GitHubWebhook] Error handling event:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to process event';
      return { success: false, error: errorMessage };
    }
  }

  async handlePullRequest(payload: WebhookPayload): Promise<{ success: boolean }> {
    console.log(`[GitHubWebhook] PR ${payload.action}: #${payload.pull_request?.number}`);
    if (payload.pull_request) {
      if (payload.action === 'closed') {
        await this.coordinator.handlePullRequestClosed?.({
          prId: payload.pull_request.id,
          prNumber: payload.pull_request.number,
          merged: (payload.pull_request as unknown as { merged?: boolean }).merged,
        } as unknown as WebhookPayload);
      } else {
        await this.coordinator.handlePullRequestEvent?.(payload.action, {
          prId: payload.pull_request.id,
          prNumber: payload.pull_request.number,
          title: payload.pull_request.title,
          branch: (payload.pull_request.head as unknown as { ref?: string })?.ref,
        } as unknown as WebhookPayload);
      }
    }
    return { success: true };
  }

  async handleCheckRun(payload: WebhookPayload): Promise<{ success: boolean; ignored?: boolean }> {
    console.log(`[GitHubWebhook] Check run: ${payload.check_run?.status}`);
    if (payload.action === 'completed' && payload.check_run) {
      const shouldDispatchFix = payload.check_run.conclusion !== 'success';
      await this.coordinator.handleCheckRunCompleted?.({
        checkRunId: payload.check_run.id,
        name: payload.check_run.name,
        conclusion: payload.check_run.conclusion || '',
        headSha: payload.check_run.head_sha,
        shouldDispatchFix,
      } as unknown as WebhookPayload);
      return { success: true };
    }
    return { success: true, ignored: true };
  }

  async handleCheckSuite(payload: WebhookPayload): Promise<{ success: boolean }> {
    console.log(`[GitHubWebhook] Check suite: ${payload.check_suite?.status}`);
    return { success: true };
  }

  async handlePullRequestReview(payload: WebhookPayload): Promise<{ success: boolean }> {
    console.log(`[GitHubWebhook] PR review: ${payload.review?.state}`);
    if (payload.review && payload.pull_request) {
      await this.coordinator.handlePullRequestReview?.({
        prId: payload.pull_request.id,
        prNumber: payload.pull_request.number,
        reviewId: payload.review.id,
        state: payload.review.state,
        reviewer: payload.review.user?.login,
        comment: (payload.review as unknown as { body?: string }).body,
        shouldMerge: payload.review.state === 'approved',
      });
    }
    return { success: true };
  }
}
