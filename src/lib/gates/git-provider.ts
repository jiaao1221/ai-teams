/**
 * Git Provider Interface
 *
 * Abstract interface for GitHub/GitLab integration
 */

export interface CreatePRParams {
  title: string
  body: string
  head: string
  base: string
  draft?: boolean
}

export interface PRUpdates {
  title?: string
  body?: string
  state?: 'open' | 'closed'
}

export interface MergeOptions {
  method?: 'merge' | 'squash' | 'rebase'
  commitTitle?: string
  commitMessage?: string
  sha?: string
}

export interface PRInfo {
  number: number
  state: 'open' | 'closed' | 'merged'
  title: string
  body: string
  head: { ref: string; sha: string }
  base: { ref: string; sha: string }
  mergeable: boolean
  mergeableState: string
  draft: boolean
}

export interface CICheck {
  name: string
  status: 'queued' | 'in_progress' | 'completed'
  conclusion: 'success' | 'failure' | 'neutral' | 'cancelled' | 'timed_out' | 'action_required' | null
  output: string
}

export interface WebhookEvent {
  type: string
  payload: unknown
}

export interface GitProvider {
  // PR Operations
  createPR(params: CreatePRParams): Promise<PRInfo>
  getPR(prNumber: number): Promise<PRInfo>
  updatePR(prNumber: number, updates: PRUpdates): Promise<PRInfo>
  mergePR(prNumber: number, options?: MergeOptions): Promise<void>

  // Branch Operations
  createBranch(name: string, base: string): Promise<void>
  deleteBranch(name: string): Promise<void>

  // CI Checks
  getCIChecks(prNumber: number): Promise<CICheck[]>

  // Webhook
  parseWebhookEvent(payload: unknown, signature: string): Promise<WebhookEvent>
}
