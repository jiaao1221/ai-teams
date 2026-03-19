import { describe, it, expect } from 'vitest'
import { ConflictDetector } from '@/lib/orchestrator/conflict-detector'

describe('ConflictDetector', () => {
  it('allows non-overlapping file intents', () => {
    const d = new ConflictDetector()
    d.declareIntent('agent-a', ['src/auth/login.ts', 'src/auth/token.ts'])
    d.declareIntent('agent-b', ['src/chat/message.ts'])
    expect(d.hasConflict('agent-b')).toBe(false)
  })
  it('detects overlapping file intents', () => {
    const d = new ConflictDetector()
    d.declareIntent('agent-a', ['src/auth/login.ts'])
    d.declareIntent('agent-b', ['src/auth/login.ts', 'src/chat/message.ts'])
    expect(d.hasConflict('agent-b')).toBe(true)
    expect(d.getConflicts('agent-b')).toEqual([{ file: 'src/auth/login.ts', heldBy: 'agent-a' }])
  })
  it('releases intents when agent completes', () => {
    const d = new ConflictDetector()
    d.declareIntent('agent-a', ['src/auth/login.ts'])
    d.release('agent-a')
    d.declareIntent('agent-b', ['src/auth/login.ts'])
    expect(d.hasConflict('agent-b')).toBe(false)
  })
  it('serializes conflicting agents', () => {
    const d = new ConflictDetector()
    d.declareIntent('agent-a', ['src/shared/utils.ts'])
    d.declareIntent('agent-b', ['src/shared/utils.ts'])
    expect(d.getSerializedOrder('src/shared/utils.ts')).toEqual(['agent-a', 'agent-b'])
  })
})
