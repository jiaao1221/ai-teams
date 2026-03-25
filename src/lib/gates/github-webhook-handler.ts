import { createHmac } from 'crypto';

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

export class GitHubWebhookHandler {
  private webhookSecret: string;

  constructor(secret: string = process.env.GITHUB_WEBHOOK_SECRET || '') {
    this.webhookSecret = secret;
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

  async handlePullRequest(payload: WebhookPayload): Promise<{ success: boolean }> {
    console.log(`[GitHubWebhook] PR ${payload.action}: #${payload.pull_request?.number}`);
    return { success: true };
  }

  async handleCheckRun(payload: WebhookPayload): Promise<{ success: boolean }> {
    console.log(`[GitHubWebhook] Check run: ${payload.check_run?.status}`);
    return { success: true };
  }

  async handleCheckSuite(payload: WebhookPayload): Promise<{ success: boolean }> {
    console.log(`[GitHubWebhook] Check suite: ${payload.check_suite?.status}`);
    return { success: true };
  }

  async handlePullRequestReview(payload: WebhookPayload): Promise<{ success: boolean }> {
    console.log(`[GitHubWebhook] PR review: ${payload.review?.state}`);
    return { success: true };
  }
}
