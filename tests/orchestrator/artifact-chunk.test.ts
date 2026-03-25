import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ArtifactChunkManager } from '@/lib/orchestrator/artifact-chunk';

describe('ArtifactChunkManager', () => {
  let tempDir: string;
  let chunkManager: ArtifactChunkManager;
  const CHUNK_SIZE = 1024; // 1KB for testing

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'artifact-test-'));
    chunkManager = new ArtifactChunkManager(tempDir, CHUNK_SIZE);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('chunkFile', () => {
    it('should split large files into chunks', async () => {
      const projectId = 'proj-001';
      const fileName = 'large-file.txt';
      const content = 'A'.repeat(3000); // 3KB content

      const result = await chunkManager.chunkFile(projectId, fileName, content);

      expect(result.totalChunks).toBe(3);
      expect(result.chunkSize).toBe(CHUNK_SIZE);
      expect(result.totalSize).toBe(3000);
    });

    it('should not split small files', async () => {
      const projectId = 'proj-002';
      const fileName = 'small-file.txt';
      const content = 'Small content'; // < 1KB

      const result = await chunkManager.chunkFile(projectId, fileName, content);

      expect(result.totalChunks).toBe(1);
      expect(result.totalSize).toBe(content.length);
    });

    it('should store chunk metadata', async () => {
      const projectId = 'proj-003';
      const fileName = 'test.txt';
      const content = 'B'.repeat(2500);

      const result = await chunkManager.chunkFile(projectId, fileName, content);

      expect(result.metadata).toBeDefined();
      expect(result.metadata.fileName).toBe(fileName);
      expect(result.metadata.projectId).toBe(projectId);
      expect(result.metadata.hash).toBeDefined();
    });
  });

  describe('reconstructFile', () => {
    it('should reconstruct file from chunks', async () => {
      const projectId = 'proj-004';
      const fileName = 'reconstruct-test.txt';
      const originalContent = 'X'.repeat(5000);

      await chunkManager.chunkFile(projectId, fileName, originalContent);
      const reconstructed = await chunkManager.reconstructFile(projectId, fileName);

      expect(reconstructed).toBe(originalContent);
    });

    it('should return null for non-existent files', async () => {
      const result = await chunkManager.reconstructFile('non-existent', 'file.txt');
      expect(result).toBeNull();
    });
  });

  describe('deleteChunks', () => {
    it('should delete all chunks for a file', async () => {
      const projectId = 'proj-005';
      const fileName = 'delete-test.txt';
      const content = 'Y'.repeat(4000);

      await chunkManager.chunkFile(projectId, fileName, content);
      await chunkManager.deleteChunks(projectId, fileName);

      const reconstructed = await chunkManager.reconstructFile(projectId, fileName);
      expect(reconstructed).toBeNull();
    });
  });

  describe('getFileStats', () => {
    it('should return file statistics', async () => {
      const projectId = 'proj-006';
      const fileName = 'stats-test.txt';
      const content = 'Z'.repeat(2000);

      await chunkManager.chunkFile(projectId, fileName, content);
      const stats = await chunkManager.getFileStats(projectId, fileName);

      expect(stats).toBeDefined();
      expect(stats?.totalSize).toBe(2000);
      expect(stats?.chunkCount).toBe(2);
    });
  });
});
