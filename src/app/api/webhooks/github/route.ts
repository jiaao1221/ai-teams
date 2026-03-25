import { NextRequest, NextResponse } from 'next/server';
import { GitHubWebhookHandler } from '@/lib/gates/github-webhook-handler';
import { SubmissionCoordinator } from '@/lib/gates/submission-coordinator';

export const runtime = 'nodejs';

// Singleton handler instance
let handler: GitHubWebhookHandler | null = null;

function getHandler(): GitHubWebhookHandler {
  if (!handler) {
    // TODO: Initialize with proper coordinator and repositories
    const mockCoordinator = {} as SubmissionCoordinator;
    const secret = process.env.GITHUB_WEBHOOK_SECRET || '';
    handler = new GitHubWebhookHandler(mockCoordinator, secret);
  }
  return handler;
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const signature = request.headers.get('X-Hub-Signature-256') || '';
    const event = request.headers.get('X-GitHub-Event') || '';

    if (!event) {
      return NextResponse.json({ error: 'Missing X-GitHub-Event header' }, { status: 400 });
    }

    const payload = await request.text();
    const webhookHandler = getHandler();

    // Verify signature
    if (!webhookHandler.verifySignature(payload, signature)) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    const data = JSON.parse(payload);

    // Route to appropriate handler
    switch (event) {
      case 'pull_request':
        await webhookHandler.handlePullRequest(data);
        break;
      case 'check_run':
        await webhookHandler.handleCheckRun(data);
        break;
      case 'check_suite':
        await webhookHandler.handleCheckSuite(data);
        break;
      case 'pull_request_review':
        await webhookHandler.handlePullRequestReview(data);
        break;
      default:
        console.log(`[GitHubWebhook] Unhandled event: ${event}`);
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('[GitHubWebhook] Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
