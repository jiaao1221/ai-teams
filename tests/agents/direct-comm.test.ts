import { describe, it, expect } from 'vitest'
import { MessageRouter } from '@/lib/agents/message-router'

describe('Agent direct communication integration', () => {
  it('QA agent sends bug report to Engineer agent', () => {
    const router = new MessageRouter()
    const engineerReceived: any[] = []
    const qaReceived: any[] = []
    router.register('qa-agent', (msg) => qaReceived.push(msg))
    router.register('engineer-agent', (msg) => engineerReceived.push(msg))

    router.route({
      type: 'direct_message', agentId: 'qa-agent', targetAgentId: 'engineer-agent',
      payload: { content: 'Bug: auth token not refreshed after expiry', file: 'src/auth/token.ts', line: 42 },
    })
    expect(engineerReceived).toHaveLength(1)
    expect(engineerReceived[0].payload.content).toContain('auth token')

    router.route({
      type: 'direct_message', agentId: 'engineer-agent', targetAgentId: 'qa-agent',
      payload: { content: 'Fixed in commit abc123, added refresh logic' },
    })
    expect(qaReceived).toHaveLength(1)
    const history = router.getHistory('qa-agent', 'engineer-agent')
    expect(history).toHaveLength(2)
  })
})
