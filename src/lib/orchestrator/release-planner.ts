export interface Story { id: string; title: string; priority: number }
export interface Release { version: string; stories: Story[]; status: 'planning' | 'in_progress' | 'released' }

export class ReleasePlanner {
  private releases = new Map<string, Release>()
  createRelease(version: string, stories: Story[]): Release {
    const r: Release = { version, stories, status: 'planning' }; this.releases.set(version, r); return r
  }
  getRelease(version: string): Release | undefined { return this.releases.get(version) }
  getPrioritizedStories(version: string): Story[] {
    const r = this.releases.get(version); if (!r) return []
    return [...r.stories].sort((a, b) => b.priority - a.priority)
  }
  updateStatus(version: string, status: Release['status']): void { const r = this.releases.get(version); if (r) r.status = status }
  getAllReleases(): Release[] { return [...this.releases.values()] }
}
