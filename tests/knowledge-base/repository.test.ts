import { describe, it, expect, beforeEach } from 'vitest'
import { KnowledgeBaseRepository } from '@/lib/db/repositories/knowledge-base'
import { createTestDb } from '../lib/db/helpers'
import { projects } from '@/lib/db/schema'

describe('KnowledgeBaseRepository', () => {
  let repo: KnowledgeBaseRepository

  beforeEach(() => {
    const db = createTestDb()
    // Seed project rows to satisfy FK constraints
    const now = new Date().toISOString()
    db.insert(projects).values({ id: 'p-1', name: 'Project 1', createdAt: now, updatedAt: now }).run()
    db.insert(projects).values({ id: 'p-2', name: 'Project 2', createdAt: now, updatedAt: now }).run()
    repo = new KnowledgeBaseRepository(db)
  })

  it('creates and retrieves an entry', () => {
    const entry = repo.create({
      projectId: 'p-1',
      category: 'api_contract',
      title: 'User Service API',
      content: 'openapi: 3.0\npaths:\n  /users:...',
      tags: ['user-service', 'rest'],
      producedBy: 'architect-agent',
    })
    expect(entry.id).toBeDefined()
    expect(entry.title).toBe('User Service API')
    expect(entry.version).toBe(1)
    const found = repo.findById(entry.id)
    expect(found).toBeDefined()
    expect(found!.category).toBe('api_contract')
  })

  it('finds entries by project and category', () => {
    repo.create({ projectId: 'p-1', category: 'api_contract', title: 'API 1', content: 'c1', tags: [], producedBy: null })
    repo.create({ projectId: 'p-1', category: 'adr', title: 'ADR 1', content: 'c2', tags: [], producedBy: null })
    repo.create({ projectId: 'p-1', category: 'api_contract', title: 'API 2', content: 'c3', tags: [], producedBy: null })
    const apis = repo.findByCategory('p-1', 'api_contract')
    expect(apis).toHaveLength(2)
    const adrs = repo.findByCategory('p-1', 'adr')
    expect(adrs).toHaveLength(1)
  })

  it('searches by keyword in title and content', () => {
    repo.create({ projectId: 'p-1', category: 'design_doc', title: 'Authentication Flow', content: 'JWT tokens...', tags: ['auth'], producedBy: null })
    repo.create({ projectId: 'p-1', category: 'design_doc', title: 'Payment Flow', content: 'Stripe integration...', tags: ['payment'], producedBy: null })
    const results = repo.search('p-1', 'auth')
    expect(results).toHaveLength(1)
    expect(results[0].title).toBe('Authentication Flow')
  })

  it('updates content and increments version', () => {
    const entry = repo.create({ projectId: 'p-1', category: 'code_convention', title: 'Style Guide', content: 'v1', tags: [], producedBy: null })
    const updated = repo.updateContent(entry.id, 'v2 updated')
    expect(updated.content).toBe('v2 updated')
    expect(updated.version).toBe(2)
  })

  it('deletes an entry', () => {
    const entry = repo.create({ projectId: 'p-1', category: 'adr', title: 'ADR-001', content: 'decision', tags: [], producedBy: null })
    repo.delete(entry.id)
    expect(repo.findById(entry.id)).toBeUndefined()
  })

  it('finds all entries for a project', () => {
    repo.create({ projectId: 'p-1', category: 'adr', title: 'A', content: 'c', tags: [], producedBy: null })
    repo.create({ projectId: 'p-1', category: 'adr', title: 'B', content: 'c', tags: [], producedBy: null })
    repo.create({ projectId: 'p-2', category: 'adr', title: 'C', content: 'c', tags: [], producedBy: null })
    expect(repo.findByProject('p-1')).toHaveLength(2)
    expect(repo.findByProject('p-2')).toHaveLength(1)
  })
})
