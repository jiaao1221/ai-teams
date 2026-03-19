import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HttpClientTool } from '@/lib/agents/tools/http-client'

describe('HttpClientTool', () => {
  let tool: HttpClientTool
  beforeEach(() => { tool = new HttpClientTool() })

  it('has correct tool definition', () => {
    expect(tool.name).toBe('http_client')
    expect(tool.definition.parameters.properties).toHaveProperty('url')
    expect(tool.definition.parameters.properties).toHaveProperty('method')
  })

  it('makes GET request', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: () => Promise.resolve('{"data":"ok"}'),
    })
    const result = await tool.execute({ url: 'https://api.example.com/data', method: 'GET' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.status).toBe(200)
    expect(parsed.body).toBe('{"data":"ok"}')
  })

  it('makes POST request with body', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true, status: 201,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: () => Promise.resolve('{"id":"123"}'),
    })
    const result = await tool.execute({ url: 'https://api.example.com/items', method: 'POST', body: '{"name":"test"}', headers: '{"Content-Type":"application/json"}' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.status).toBe(201)
  })

  it('handles errors gracefully', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))
    const result = await tool.execute({ url: 'https://unreachable.com', method: 'GET' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.error).toContain('Network error')
  })

  it('blocks requests to localhost/internal IPs', async () => {
    const result = await tool.execute({ url: 'http://localhost:3000/admin', method: 'GET' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.error).toContain('blocked')
  })
})
