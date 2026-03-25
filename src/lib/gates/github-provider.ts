/**
 * GitHub Provider Implementation
 *
 * GitHub API integration using Octokit
 */

import type { Octokit } from '@octokit/rest'
import type {
  GitProvider,
  CreatePRParams,
  PRUpdates,
  MergeOptions,
  PRInfo,
  CICheck,
  WebhookEvent,
} from './git-provider'

export class GitHubProvider implements GitProvider {
  constructor(
    private octokit: Octokit,
    private owner: string,
    private repo: string
  ) {}

  /**
   * Create a new pull request
   */
  async createPR(params: CreatePRParams): Promise<PRInfo> {
    const { data } = await this.octokit.rest.pulls.create({
      owner: this.owner,
      repo: this.repo,
      title: params.title,
      body: params.body,
      head: params.head,
      base: params.base,
      draft: params.draft,
    })

    return this.mapPRResponse(data)
  }

  /**
   * Get pull request by number
   */
  async getPR(prNumber: number): Promise<PRInfo> {
    const { data } = await this.octokit.rest.pulls.get({
      owner: this.owner,
      repo: this.repo,
      pull_number: prNumber,
    })

    return this.mapPRResponse(data)
  }

  /**
   * Update pull request
   */
  async updatePR(prNumber: number, updates: PRUpdates): Promise<PRInfo> {
    const { data } = await this.octokit.rest.pulls.update({
      owner: this.owner,
      repo: this.repo,
      pull_number: prNumber,
      title: updates.title,
      body: updates.body,
      state: updates.state,
    })

    return this.mapPRResponse(data)
  }

  /**
   * Merge pull request
   */
  async mergePR(prNumber: number, options?: MergeOptions): Promise<void> {
    await this.octokit.rest.pulls.merge({
      owner: this.owner,
      repo: this.repo,
      pull_number: prNumber,
      merge_method: options?.method,
      commit_title: options?.commitTitle,
      commit_message: options?.commitMessage,
      sha: options?.sha,
    })
  }

  /**
   * Create a new branch
   */
  async createBranch(name: string, base: string): Promise<void> {
    // Get the base branch SHA
    const { data: baseRef } = await this.octokit.rest.git.getRef({
      owner: this.owner,
      repo: this.repo,
      ref: `heads/${base}`,
    })

    // Create new branch
    await this.octokit.rest.git.createRef({
      owner: this.owner,
      repo: this.repo,
      ref: `refs/heads/${name}`,
      sha: baseRef.object.sha,
    })
  }

  /**
   * Delete a branch
   */
  async deleteBranch(name: string): Promise<void> {
    await this.octokit.rest.git.deleteRef({
      owner: this.owner,
      repo: this.repo,
      ref: `heads/${name}`,
    })
  }

  /**
   * Get CI checks for a PR
   */
  async getCIChecks(prNumber: number): Promise<CICheck[]> {
    // Get PR info to find head SHA
    const pr = await this.getPR(prNumber)
    const headSha = pr.head.sha

    const { data } = await this.octokit.rest.checks.listForRef({
      owner: this.owner,
      repo: this.repo,
      ref: headSha,
    })

    return data.check_runs.map((check) => ({
      name: check.name,
      status: check.status as CICheck['status'],
      conclusion: check.conclusion as CICheck['conclusion'],
      output: check.output?.summary || '',
    }))
  }

  /**
   * Parse webhook event
   */
  async parseWebhookEvent(
    payload: unknown,
    signature: string
  ): Promise<WebhookEvent> {
    // In real implementation, verify signature with webhook secret
    // For now, just parse the payload
    const event = payload as { action?: string; [key: string]: unknown }

    // Determine event type
    let type = 'unknown'
    if ('pull_request' in event) {
      type = `pull_request.${event.action || 'unknown'}`
    } else if ('check_run' in event) {
      type = `check_run.${event.action || 'unknown'}`
    } else if ('check_suite' in event) {
      type = `check_suite.${event.action || 'unknown'}`
    }

    return {
      type,
      payload,
    }
  }

  /**
   * Map GitHub API response to PRInfo
   */
  private mapPRResponse(data: {
    number: number
    state: string
    title: string
    body: string | null
    head: { ref: string; sha: string }
    base: { ref: string; sha: string }
    mergeable?: boolean | null
    mergeable_state?: string
    draft?: boolean
  }): PRInfo {
    return {
      number: data.number,
      state: data.state as PRInfo['state'],
      title: data.title,
      body: data.body || '',
      head: data.head,
      base: data.base,
      mergeable: data.mergeable ?? false,
      mergeableState: data.mergeable_state || '',
      draft: data.draft ?? false,
    }
  }
}

/**
 * Create GitHub provider from token
 */
export function createGitHubProvider(
  token: string,
  owner: string,
  repo: string
): GitHubProvider {
  // Dynamic import to avoid issues if octokit is not available
  const { Octokit } = require('@octokit/rest')
  const octokit = new Octokit({ auth: token })
  return new GitHubProvider(octokit, owner, repo)
}
