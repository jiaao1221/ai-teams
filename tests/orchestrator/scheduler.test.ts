import { describe, it, expect } from 'vitest'
import { TaskScheduler, SchedulableTask } from '@/lib/orchestrator/scheduler'

describe('TaskScheduler', () => {
  it('returns independent tasks as parallel-ready (V1 compat)', () => {
    const tasks: SchedulableTask[] = [
      { id: 't1', status: 'pending', dependsOn: [] },
      { id: 't2', status: 'pending', dependsOn: [] },
    ]
    const scheduler = new TaskScheduler(tasks)
    expect(scheduler.getReady()).toHaveLength(2)
  })

  it('respects dependency ordering', () => {
    const tasks: SchedulableTask[] = [
      { id: 't1', status: 'pending', dependsOn: [] },
      { id: 't2', status: 'pending', dependsOn: ['t1'] },
    ]
    const scheduler = new TaskScheduler(tasks)
    expect(scheduler.getReady().map(t => t.id)).toEqual(['t1'])
  })

  it('releases downstream after completion', () => {
    const tasks: SchedulableTask[] = [
      { id: 't1', status: 'completed', dependsOn: [] },
      { id: 't2', status: 'pending', dependsOn: ['t1'] },
      { id: 't3', status: 'pending', dependsOn: ['t1'] },
    ]
    const scheduler = new TaskScheduler(tasks)
    expect(scheduler.getReady().map(t => t.id)).toEqual(['t2', 't3'])
  })

  it('supports parallel groups with max concurrency', () => {
    const tasks: SchedulableTask[] = [
      { id: 't1', status: 'pending', dependsOn: [], group: 'impl' },
      { id: 't2', status: 'pending', dependsOn: [], group: 'impl' },
      { id: 't3', status: 'pending', dependsOn: [], group: 'impl' },
      { id: 't4', status: 'pending', dependsOn: [], group: 'impl' },
    ]
    const scheduler = new TaskScheduler(tasks)
    const ready = scheduler.getReady({ maxConcurrency: 2 })
    expect(ready).toHaveLength(2)
  })

  it('detects all tasks complete', () => {
    const tasks: SchedulableTask[] = [
      { id: 't1', status: 'completed', dependsOn: [] },
      { id: 't2', status: 'completed', dependsOn: ['t1'] },
    ]
    const scheduler = new TaskScheduler(tasks)
    expect(scheduler.isComplete()).toBe(true)
  })

  it('treats failed tasks as terminal for isComplete (V1 compat)', () => {
    const tasks: SchedulableTask[] = [
      { id: 't1', status: 'completed', dependsOn: [] },
      { id: 't2', status: 'failed', dependsOn: ['t1'] },
    ]
    const scheduler = new TaskScheduler(tasks)
    expect(scheduler.isComplete()).toBe(true)
    expect(scheduler.hasFailed()).toBe(true)
  })

  it('detects failure', () => {
    const tasks: SchedulableTask[] = [
      { id: 't1', status: 'failed', dependsOn: [] },
      { id: 't2', status: 'pending', dependsOn: ['t1'] },
    ]
    const scheduler = new TaskScheduler(tasks)
    expect(scheduler.hasFailed()).toBe(true)
  })
})
