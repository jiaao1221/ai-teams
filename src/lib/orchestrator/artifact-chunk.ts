import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { createHash } from 'crypto';

export interface ChunkResult {
  totalChunks: number;
  chunkSize: number;
  totalSize: number;
  metadata: {
    fileName: string;
    projectId: string;
    hash: string;
    createdAt: string;
  };
}

export interface FileStats {
  totalSize: number;
  chunkCount: number;
  fileName: string;
  projectId: string;
}

export class ArtifactChunkManager {
  constructor(
    private baseDir: string,
    private chunkSize: number = 10240 // Default 10KB
  ) {}

  private getProjectDir(projectId: string): string {
    return join(this.baseDir, 'artifacts', projectId, 'chunks');
  }

  private getMetadataPath(projectId: string, fileName: string): string {
    const safeName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    return join(this.getProjectDir(projectId), `${safeName}.meta.json`);
  }

  private getChunkPath(projectId: string, fileName: string, chunkIndex: number): string {
    const safeName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    return join(this.getProjectDir(projectId), `${safeName}.chunk.${chunkIndex}`);
  }

  private computeHash(content: string): string {
    return createHash('sha256').update(content).digest('hex').slice(0, 16);
  }

  async chunkFile(projectId: string, fileName: string, content: string): Promise<ChunkResult> {
    const projectDir = this.getProjectDir(projectId);
    mkdirSync(projectDir, { recursive: true });

    const totalSize = content.length;
    const hash = this.computeHash(content);
    const totalChunks = Math.ceil(totalSize / this.chunkSize);

    // Write chunks
    for (let i = 0; i < totalChunks; i++) {
      const start = i * this.chunkSize;
      const end = Math.min(start + this.chunkSize, totalSize);
      const chunkContent = content.slice(start, end);
      const chunkPath = this.getChunkPath(projectId, fileName, i);
      mkdirSync(dirname(chunkPath), { recursive: true });
      writeFileSync(chunkPath, chunkContent, 'utf-8');
    }

    // Write metadata
    const metadata = {
      fileName,
      projectId,
      hash,
      totalChunks,
      chunkSize: this.chunkSize,
      totalSize,
      createdAt: new Date().toISOString(),
    };
    writeFileSync(this.getMetadataPath(projectId, fileName), JSON.stringify(metadata, null, 2));

    return {
      totalChunks,
      chunkSize: this.chunkSize,
      totalSize,
      metadata: {
        fileName,
        projectId,
        hash,
        createdAt: metadata.createdAt,
      },
    };
  }

  async reconstructFile(projectId: string, fileName: string): Promise<string | null> {
    const metadataPath = this.getMetadataPath(projectId, fileName);

    if (!existsSync(metadataPath)) {
      return null;
    }

    const metadata = JSON.parse(readFileSync(metadataPath, 'utf-8'));
    const chunks: string[] = [];

    for (let i = 0; i < metadata.totalChunks; i++) {
      const chunkPath = this.getChunkPath(projectId, fileName, i);
      if (!existsSync(chunkPath)) {
        return null;
      }
      chunks.push(readFileSync(chunkPath, 'utf-8'));
    }

    return chunks.join('');
  }

  async deleteChunks(projectId: string, fileName: string): Promise<void> {
    const metadataPath = this.getMetadataPath(projectId, fileName);

    if (!existsSync(metadataPath)) {
      return;
    }

    const metadata = JSON.parse(readFileSync(metadataPath, 'utf-8'));

    // Delete all chunks
    for (let i = 0; i < metadata.totalChunks; i++) {
      const chunkPath = this.getChunkPath(projectId, fileName, i);
      if (existsSync(chunkPath)) {
        rmSync(chunkPath);
      }
    }

    // Delete metadata
    rmSync(metadataPath);
  }

  async getFileStats(projectId: string, fileName: string): Promise<FileStats | null> {
    const metadataPath = this.getMetadataPath(projectId, fileName);

    if (!existsSync(metadataPath)) {
      return null;
    }

    const metadata = JSON.parse(readFileSync(metadataPath, 'utf-8'));

    return {
      totalSize: metadata.totalSize,
      chunkCount: metadata.totalChunks,
      fileName: metadata.fileName,
      projectId: metadata.projectId,
    };
  }
}
