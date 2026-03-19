interface Feedback { source: string; type: 'slo_breach' | 'recurring_bug' | 'feature_request' | 'performance_degradation'; data: Record<string, any> }
interface DiscoveryInput { issues: Feedback[]; featureRequests: Feedback[] }
const SEV: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }

export class FeedbackLoopConnector {
  private feedback: Feedback[] = []
  addFeedback(fb: Feedback): void { this.feedback.push(fb) }
  getAllFeedback(): Feedback[] { return [...this.feedback] }
  generateDiscoveryInput(): DiscoveryInput {
    const issues = this.feedback.filter(f => f.type !== 'feature_request').sort((a, b) => (SEV[a.data.severity] ?? 99) - (SEV[b.data.severity] ?? 99))
    const featureRequests = this.feedback.filter(f => f.type === 'feature_request')
    this.feedback = []; return { issues, featureRequests }
  }
}
