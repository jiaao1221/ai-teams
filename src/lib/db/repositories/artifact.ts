import { eq, and, desc } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { DB } from "../index";
import { artifacts, artifactChunks } from "../schema";

interface CreateArtifactInput {
  projectId: string;
  type: "spec" | "plan" | "code" | "test" | "review" | "report" | "ui_design";
  name: string;
  content?: string;
  contentRef?: string;
  producedBy?: string;
}

const MAX_ARTIFACT_CONTENT_SIZE = 10000; // 10KB limit for inline storage

export class ArtifactRepository {
  constructor(private db: DB) {}

  create(input: CreateArtifactInput) {
    const id = uuid();
    const now = new Date().toISOString();
    this.db.insert(artifacts).values({
      id,
      projectId: input.projectId,
      type: input.type,
      name: input.name,
      content: input.content || "",
      contentRef: input.contentRef || null,
      producedBy: input.producedBy || null,
      version: 1,
      createdAt: now,
    }).run();
    return this.findById(id)!;
  }

  findById(id: string) {
    return this.db.select().from(artifacts).where(eq(artifacts.id, id)).get();
  }

  findByProject(projectId: string) {
    return this.db.select().from(artifacts).where(eq(artifacts.projectId, projectId)).all();
  }

  findByProjectAndType(projectId: string, type: "spec" | "plan" | "code" | "test" | "review" | "report" | "ui_design") {
    return this.db.select().from(artifacts)
      .where(and(eq(artifacts.projectId, projectId), eq(artifacts.type, type))).all();
  }

  updateContent(id: string, content: string) {
    const current = this.findById(id);
    if (!current) throw new Error(`Artifact ${id} not found`);
    this.db.update(artifacts)
      .set({ content, version: current.version + 1 })
      .where(eq(artifacts.id, id)).run();
    return this.findById(id)!;
  }

  delete(id: string) {
    this.db.delete(artifacts).where(eq(artifacts.id, id)).run();
  }

  deleteByProject(projectId: string) {
    this.db.delete(artifacts).where(eq(artifacts.projectId, projectId)).run();
  }

  findLatestByProjectAndType(projectId: string, type: "spec" | "plan" | "code" | "test" | "review" | "report") {
    return this.db.select().from(artifacts)
      .where(and(eq(artifacts.projectId, projectId), eq(artifacts.type, type)))
      .orderBy(desc(artifacts.createdAt))
      .get();
  }

  // ============================================================================
  // Chunked Content Support for Large Files
  // ============================================================================

  /**
   * Create artifact with automatic chunking for large content
   */
  createWithChunking(input: CreateArtifactInput & { content: string }) {
    const shouldChunk = input.content.length > MAX_ARTIFACT_CONTENT_SIZE;

    if (!shouldChunk) {
      // Small content - store inline
      return this.create(input);
    }

    // Large content - store in chunks
    const id = uuid();
    const now = new Date().toISOString();

    // Create artifact record with truncated content preview
    this.db.insert(artifacts).values({
      id,
      projectId: input.projectId,
      type: input.type,
      name: input.name,
      content: input.content.slice(0, 200) + "... [content stored in chunks]",
      contentRef: `chunks://${id}`,
      producedBy: input.producedBy || null,
      version: 1,
      createdAt: now,
    }).run();

    // Store content in chunks
    this.storeChunks(id, input.content);

    return this.findById(id)!;
  }

  /**
   * Store content in chunks
   */
  private storeChunks(artifactId: string, content: string): void {
    const chunkSize = MAX_ARTIFACT_CONTENT_SIZE;
    const totalChunks = Math.ceil(content.length / chunkSize);
    const now = new Date().toISOString();

    for (let i = 0; i < totalChunks; i++) {
      const start = i * chunkSize;
      const end = Math.min(start + chunkSize, content.length);
      const chunkContent = content.slice(start, end);

      this.db.insert(artifactChunks).values({
        id: uuid(),
        artifactId,
        chunkIndex: i,
        content: chunkContent,
        createdAt: now,
      }).run();
    }
  }

  /**
   * Retrieve full content including chunked content
   */
  getFullContent(artifactId: string): string | null {
    const artifact = this.findById(artifactId);
    if (!artifact) return null;

    // Check if content is chunked
    if (artifact.contentRef?.startsWith("chunks://")) {
      return this.reconstructFromChunks(artifactId);
    }

    return artifact.content;
  }

  /**
   * Reconstruct content from chunks
   */
  private reconstructFromChunks(artifactId: string): string {
    const chunks = this.db.select().from(artifactChunks)
      .where(eq(artifactChunks.artifactId, artifactId))
      .orderBy(artifactChunks.chunkIndex)
      .all();

    return chunks.map(c => c.content).join("");
  }

  /**
   * Update content with automatic chunking
   */
  updateContentWithChunking(id: string, content: string) {
    const artifact = this.findById(id);
    if (!artifact) throw new Error(`Artifact ${id} not found`);

    // Delete old chunks if they exist
    if (artifact.contentRef?.startsWith("chunks://")) {
      this.deleteChunks(id);
    }

    const shouldChunk = content.length > MAX_ARTIFACT_CONTENT_SIZE;

    if (!shouldChunk) {
      // Small content - store inline
      this.db.update(artifacts)
        .set({ content, contentRef: null, version: artifact.version + 1 })
        .where(eq(artifacts.id, id)).run();
    } else {
      // Large content - store in chunks
      this.db.update(artifacts)
        .set({
          content: content.slice(0, 200) + "... [content stored in chunks]",
          contentRef: `chunks://${id}`,
          version: artifact.version + 1,
        })
        .where(eq(artifacts.id, id)).run();
      this.storeChunks(id, content);
    }

    return this.findById(id)!;
  }

  /**
   * Delete chunks for an artifact
   */
  private deleteChunks(artifactId: string): void {
    this.db.delete(artifactChunks).where(eq(artifactChunks.artifactId, artifactId)).run();
  }

  /**
   * Delete artifact and its chunks
   */
  deleteWithChunks(id: string) {
    this.deleteChunks(id);
    this.delete(id);
  }
}
