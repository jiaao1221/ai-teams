import { v4 as uuid } from 'uuid'
import type { SubWorkflowStatus } from './types'

export interface ChildWorkflow {
  id: string
  parentRunId: string
  label: string
  status: SubWorkflowStatus
}

export class SubWorkflowManager {
  private parentRunId: string
  private children: ChildWorkflow[] = []

  constructor(parentRunId: string) {
    this.parentRunId = parentRunId
  }

  createChild(label: string): ChildWorkflow {
    const child: ChildWorkflow = {
      id: uuid(),
      parentRunId: this.parentRunId,
      label,
      status: 'pending',
    }
    this.children.push(child)
    return child
  }

  updateStatus(childId: string, status: SubWorkflowStatus): void {
    const child = this.children.find(c => c.id === childId)
    if (child) child.status = status
  }

  getChildren(): ChildWorkflow[] {
    return [...this.children]
  }

  getPending(): ChildWorkflow[] {
    return this.children.filter(c => c.status === 'pending')
  }

  isConverged(): boolean {
    return this.children.length > 0 && this.children.every(c => c.status === 'completed')
  }

  hasFailed(): boolean {
    return this.children.some(c => c.status === 'failed')
  }
}
