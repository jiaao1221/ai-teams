export interface AgentMessage {
  type: 'direct_message'
  agentId: string
  targetAgentId: string
  payload: Record<string, unknown>
}

type SendFn = (message: Omit<AgentMessage, 'targetAgentId'>) => void

export class MessageRouter {
  private agents = new Map<string, SendFn>()
  private history: AgentMessage[] = []

  register(agentId: string, sendFn: SendFn): void { this.agents.set(agentId, sendFn) }
  unregister(agentId: string): void { this.agents.delete(agentId) }
  isRegistered(agentId: string): boolean { return this.agents.has(agentId) }

  route(message: AgentMessage): boolean {
    const targetSend = this.agents.get(message.targetAgentId)
    if (!targetSend) return false
    this.history.push(message)
    targetSend({ type: message.type, agentId: message.agentId, payload: message.payload })
    return true
  }

  getHistory(agentA: string, agentB: string): AgentMessage[] {
    return this.history.filter(
      (m) =>
        (m.agentId === agentA && m.targetAgentId === agentB) ||
        (m.agentId === agentB && m.targetAgentId === agentA)
    )
  }
}
