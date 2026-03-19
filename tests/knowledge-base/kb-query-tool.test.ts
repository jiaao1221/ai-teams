import { describe, it, expect, beforeEach } from 'vitest'
import { KBQueryTool } from '@/lib/agents/tools/kb-query'
import { KnowledgeBaseRepository } from '@/lib/db/repositories/knowledge-base'
import { createTestDb } from '../lib/db/helpers'
import { projects } from '@/lib/db/schema'

describe('KBQueryTool', () => {
  let tool: KBQueryTool
  let repo: KnowledgeBaseRepository

  beforeEach(() => {
    const db = createTestDb()
    const now = new Date().toISOString()
    db.insert(projects).values({ id: 'p-1', name: 'Project 1', createdAt: now, updatedAt: now }).run()
    repo = new KnowledgeBaseRepository(db)
    tool = new KBQueryTool(repo)
    repo.create({ projectId: 'p-1', category: 'api_contract', title: 'User API', content: 'GET /users', tags: ['user'], producedBy: null })
    repo.create({ projectId: 'p-1', category: 'adr', title: 'ADR-001: Use JWT', content: 'We chose JWT for auth', tags: ['auth'], producedBy: null })
    repo.create({ projectId: 'p-1', category: 'code_convention', title: 'Naming', content: 'Use camelCase', tags: [], producedBy: null })
  })

  it('has correct tool definition', () => {
    expect(tool.name).toBe('kb_query')
    expect(tool.definition.parameters.properties).toHaveProperty('project_id')
    expect(tool.definition.parameters.properties).toHaveProperty('query')
  })

  it('searches by keyword', async () => {
    const result = await tool.execute({ project_id: 'p-1', query: 'JWT' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.results).toHaveLength(1)
    expect(parsed.results[0].title).toBe('ADR-001: Use JWT')
  })

  it('filters by category', async () => {
    const result = await tool.execute({ project_id: 'p-1', category: 'api_contract' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.results).toHaveLength(1)
    expect(parsed.results[0].title).toBe('User API')
  })

  it('lists all when no query or category', async () => {
    const result = await tool.execute({ project_id: 'p-1' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.results).toHaveLength(3)
  })

  it('returns empty for no matches', async () => {
    const result = await tool.execute({ project_id: 'p-1', query: 'nonexistent' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.results).toHaveLength(0)
  })
})
