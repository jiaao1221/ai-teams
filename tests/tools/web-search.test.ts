import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WebSearchTool } from '@/lib/agents/tools/web-search'

describe('WebSearchTool', () => {
  let tool: WebSearchTool
  beforeEach(() => { tool = new WebSearchTool() })

  it('has correct tool definition', () => {
    expect(tool.name).toBe('web_search')
    expect(tool.definition.parameters.properties).toHaveProperty('query')
  })

  it('returns search results', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [
        { title: 'Result 1', url: 'https://example.com/1', snippet: 'First result' },
        { title: 'Result 2', url: 'https://example.com/2', snippet: 'Second result' },
      ]}),
    })
    const result = await tool.execute({ query: 'test search' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.results).toHaveLength(2)
    expect(parsed.results[0].title).toBe('Result 1')
  })

  it('handles API errors', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('API unavailable'))
    const result = await tool.execute({ query: 'test' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.error).toContain('API unavailable')
  })

  it('limits results count', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: Array.from({ length: 20 }, (_, i) => ({ title: `Result ${i}`, url: `https://example.com/${i}`, snippet: `Snippet ${i}` })) }),
    })
    const result = await tool.execute({ query: 'test', max_results: 5 }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.results).toHaveLength(5)
  })
})
