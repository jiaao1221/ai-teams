import { describe, it, expect } from 'vitest'
import { RetryTracker } from '@/lib/orchestrator/retry'

describe('RetryTracker', () => {
  it('allows first attempt', () => {
    const tracker = new RetryTracker()
    expect(tracker.canRetry('gate:sec-audit', 'CVE-2024-001')).toBe(true)
  })

  it('tracks same-issue retries up to max 3', () => {
    const tracker = new RetryTracker()
    tracker.recordFailure('gate:sec-audit', 'CVE-2024-001')
    tracker.recordFailure('gate:sec-audit', 'CVE-2024-001')
    tracker.recordFailure('gate:sec-audit', 'CVE-2024-001')
    expect(tracker.canRetry('gate:sec-audit', 'CVE-2024-001')).toBe(false)
  })

  it('resets count for new issue', () => {
    const tracker = new RetryTracker()
    tracker.recordFailure('gate:sec-audit', 'CVE-2024-001')
    tracker.recordFailure('gate:sec-audit', 'CVE-2024-001')
    tracker.recordFailure('gate:sec-audit', 'CVE-2024-001')
    expect(tracker.canRetry('gate:sec-audit', 'CVE-2024-002')).toBe(true)
  })

  it('enforces cross-phase loop cap of 5', () => {
    const tracker = new RetryTracker()
    for (let i = 0; i < 5; i++) {
      tracker.recordFailure('gate:sec-audit', `issue-${i}`)
    }
    expect(tracker.isDeadlocked('gate:sec-audit')).toBe(true)
  })

  it('returns escalation level', () => {
    const tracker = new RetryTracker()
    expect(tracker.getEscalationLevel('gate:sec-audit', 'CVE-001')).toBe(0)
    tracker.recordFailure('gate:sec-audit', 'CVE-001')
    expect(tracker.getEscalationLevel('gate:sec-audit', 'CVE-001')).toBe(1)
    tracker.recordFailure('gate:sec-audit', 'CVE-001')
    expect(tracker.getEscalationLevel('gate:sec-audit', 'CVE-001')).toBe(2)
    tracker.recordFailure('gate:sec-audit', 'CVE-001')
    expect(tracker.getEscalationLevel('gate:sec-audit', 'CVE-001')).toBe(3)
  })
})
