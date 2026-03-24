/**
 * GitHub Webhook Handler
 *
 * Handles GitHub webhook events and dispatches to appropriate handlers
 */

import { createHmac } from 'crypto'
import type { SubmissionCoordinator } from './submission-coordinator'

export interface WebhookResult {
  success: boolean
  ignored?: boolean
  error?: string
}

export interface WebhookHeaders {
  'x-hub-signature-256'?: string
  'x-github-event'?: string
}

export interface HandlerOptions {
  strict?: boolean
}

export class GitHubWebhookHandler {
  constructor(
    private coordinator: SubmissionCoordinator,
    private secret: string,
    private options: HandlerOptions = {}
  ) {}

  /**
   * Handle incoming webhook event
   */
  async handleEvent(payload: string, headers: WebhookHeaders): Promise<WebhookResult> {
    try {
      // Verify signature if secret is provided or in strict mode
      if (this.secret || this.options.strict) {
        const signature = headers['x-hub-signature-256']
        if (!signature) {
          return { success: false, error: 'Missing webhook signature' }
        }

        const isValid = this.verifySignature(payload, signature)
        if (!isValid) {
          return { success: false, error: 'Invalid webhook signature' }
        }
      }

      // Get event type
      const eventType = headers['x-github-event']
      if (!eventType) {
        return { success: false, error: 'Missing event type header' }
      }

      // Parse payload
      let data: Record<string, any>
      try {
        data = JSON.parse(payload)
      } catch {
        return { success: false, error: 'Invalid JSON payload' }
      }

      // Route to appropriate handler
      return await this.routeEvent(eventType, data)
    } catch (error) {
      return { success: false, error: String(error) }
    }
  }

  /**
   * Verify webhook signature
   */
  private verifySignature(payload: string, signature: string): boolean {
    if (!signature.startsWith('sha256=')) {
      return false
    }

    const expectedSignature = createHmac('sha256', this.secret)
      .update(payload)
      .digest('hex')

    const actualSignature = signature.slice(7) // Remove 'sha256=' prefix

    // Use timing-safe comparison
    try {
      return timingSafeCompare(actualSignature, expectedSignature)
    } catch {
      return false
    }
  }

  /**
   * Route event to appropriate handler
   */
  private async routeEvent(eventType: string, data: Record<string, any>): Promise<WebhookResult> {
    switch (eventType) {
      case 'check_run':
        return await this.handleCheckRun(data)
      case 'pull_request':
        return await this.handlePullRequest(data)
      case 'pull_request_review':
        return await this.handlePullRequestReview(data)
      default:
        return { success: true, ignored: true }
    }
  }

  /**
   * Handle check_run events
   */
  private async handleCheckRun(data: Record<string, any>): Promise<WebhookResult> {
    const action = data.action

    // Only handle completed check runs
    if (action !== 'completed') {
      return { success: true, ignored: true }
    }

    const checkRun = data.check_run
    if (!checkRun) {
      return { success: false, error: 'Missing check_run data' }
    }

    const eventData = {
      checkRunId: checkRun.id,
      name: checkRun.name,
      conclusion: checkRun.conclusion,
      headSha: checkRun.head_sha,
      output: checkRun.output,
      shouldDispatchFix: checkRun.conclusion === 'failure',
    }

    await this.coordinator.handleCheckRunCompleted(eventData)
    return { success: true }
  }

  /**
   * Handle pull_request events
   */
  private async handlePullRequest(data: Record<string, any>): Promise<WebhookResult> {
    const action = data.action
    const pr = data.pull_request

    if (!pr) {
      return { success: false, error: 'Missing pull_request data' }
    }

    // Handle closed PR separately
    if (action === 'closed') {
      return await this.handlePullRequestClosed(data)
    }

    // Only handle relevant actions
    if (!['opened', 'synchronize', 'reopened'].includes(action)) {
      return { success: true, ignored: true }
    }

    const eventData = {
      prId: pr.id,
      prNumber: pr.number,
      title: pr.title,
      branch: pr.head?.ref,
      sha: pr.head?.sha,
      baseBranch: pr.base?.ref,
      repository: data.repository?.full_name,
    }

    await this.coordinator.handlePullRequestEvent(action, eventData)
    return { success: true }
  }

  /**
   * Handle pull_request closed event
   */
  private async handlePullRequestClosed(data: Record<string, any>): Promise<WebhookResult> {
    const pr = data.pull_request

    const eventData = {
      prId: pr.id,
      prNumber: pr.number,
      merged: pr.merged || false,
      repository: data.repository?.full_name,
    }

    await this.coordinator.handlePullRequestClosed(eventData)
    return { success: true }
  }

  /**
   * Handle pull_request_review events
   */
  private async handlePullRequestReview(data: Record<string, any>): Promise<WebhookResult> {
    const action = data.action

    // Only handle submitted reviews
    if (action !== 'submitted') {
      return { success: true, ignored: true }
    }

    const pr = data.pull_request
    const review = data.review

    if (!pr || !review) {
      return { success: false, error: 'Missing pull_request or review data' }
    }

    const eventData = {
      prId: pr.id,
      prNumber: pr.number,
      reviewId: review.id,
      state: review.state,
      reviewer: review.user?.login,
      comment: review.body,
      shouldMerge: review.state === 'approved',
    }

    await this.coordinator.handlePullRequestReview(eventData)
    return { success: true }
  }
}

/**
 * Timing-safe string comparison to prevent timing attacks
 */
function timingSafeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false
  }

  let result = 0
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }

  return result === 0
}
