import { describe, it, expect, vi } from 'vitest'
import { MessageRouter } from '@/lib/agents/message-router'

describe('MessageRouter', () => {
  it('registers agents', () => {
    const router = new MessageRouter()
    router.register('agent-1', vi.fn())
    expect(router.isRegistered('agent-1')).toBe(true)
  })

  it('routes message to target agent', () => {
    const router = new MessageRouter()
    const sendA = vi.fn()
    const sendB = vi.fn()
    router.register('agent-a', sendA)
    router.register('agent-b', sendB)
    router.route({ type: 'direct_message', agentId: 'agent-a', targetAgentId: 'agent-b', payload: { content: 'Found a bug in auth module' } })
    expect(sendB).toHaveBeenCalledWith(expect.objectContaining({ type: 'direct_message', agentId: 'agent-a', payload: { content: 'Found a bug in auth module' } }))
    expect(sendA).not.toHaveBeenCalled()
  })

  it('returns false for unregistered target', () => {
    const router = new MessageRouter()
    const result = router.route({ type: 'direct_message', agentId: 'agent-a', targetAgentId: 'nonexistent', payload: { content: 'hello' } })
    expect(result).toBe(false)
  })

  it('unregisters agents', () => {
    const router = new MessageRouter()
    router.register('agent-1', vi.fn())
    router.unregister('agent-1')
    expect(router.isRegistered('agent-1')).toBe(false)
  })

  it('tracks message history', () => {
    const router = new MessageRouter()
    router.register('agent-a', vi.fn())
    router.register('agent-b', vi.fn())
    router.route({ type: 'direct_message', agentId: 'agent-a', targetAgentId: 'agent-b', payload: { content: 'msg 1' } })
    router.route({ type: 'direct_message', agentId: 'agent-b', targetAgentId: 'agent-a', payload: { content: 'msg 2' } })
    const history = router.getHistory('agent-a', 'agent-b')
    expect(history).toHaveLength(2)
  })
})
