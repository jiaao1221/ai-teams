import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { BinaryFileHandler } from '@/lib/orchestrator/binary-file-handler';

describe('BinaryFileHandler', () => {
  let tempDir: string;
  let handler: BinaryFileHandler;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'binary-test-'));
    handler = new BinaryFileHandler(tempDir);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('detectFileType', () => {
    it('should detect text files', () => {
      expect(handler.detectFileType('hello.txt')).toBe('text');
      expect(handler.detectFileType('script.js')).toBe('text');
      expect(handler.detectFileType('README.md')).toBe('text');
    });

    it('should detect binary files by extension', () => {
      expect(handler.detectFileType('image.png')).toBe('binary');
      expect(handler.detectFileType('data.pdf')).toBe('binary');
      expect(handler.detectFileType('archive.zip')).toBe('binary');
    });

    it('should detect images', () => {
      expect(handler.isImage('photo.jpg')).toBe(true);
      expect(handler.isImage('icon.png')).toBe(true);
      expect(handler.isImage('doc.pdf')).toBe(false);
    });
  });

  describe('storeBinaryFile', () => {
    it('should store binary file metadata', async () => {
      const projectId = 'proj-001';
      const fileName = 'image.png';
      const buffer = Buffer.from([0x89, 0x50, 0x4E, 0x47]); // PNG magic bytes

      const result = await handler.storeBinaryFile(projectId, fileName, buffer);

      expect(result.fileName).toBe(fileName);
      expect(result.mimeType).toBe('image/png');
      expect(result.size).toBe(4);
      expect(result.hash).toBeDefined();
      expect(result.isBinary).toBe(true);
    });

    it('should store binary content to filesystem', async () => {
      const projectId = 'proj-002';
      const fileName = 'data.bin';
      const buffer = Buffer.from([0x00, 0x01, 0x02, 0x03]);

      const result = await handler.storeBinaryFile(projectId, fileName, buffer);

      // Verify content was stored
      const retrieved = await handler.retrieveBinaryFile(projectId, fileName);
      expect(retrieved).toEqual(buffer);
    });

    it('should compute file hash', async () => {
      const projectId = 'proj-003';
      const fileName = 'test.txt';
      const content = 'Hello, World!';

      const result = await handler.storeBinaryFile(projectId, fileName, Buffer.from(content));

      expect(result.hash).toBeDefined();
      expect(result.hash.length).toBe(64); // SHA-256 hex length
    });
  });

  describe('getFileMetadata', () => {
    it('should return metadata for stored binary files', async () => {
      const projectId = 'proj-004';
      const fileName = 'document.pdf';
      const buffer = Buffer.from('PDF content simulation');

      await handler.storeBinaryFile(projectId, fileName, buffer);
      const metadata = await handler.getFileMetadata(projectId, fileName);

      expect(metadata).toBeDefined();
      expect(metadata?.fileName).toBe(fileName);
      expect(metadata?.mimeType).toBe('application/pdf');
      expect(metadata?.size).toBe(buffer.length);
    });

    it('should return null for non-existent files', async () => {
      const metadata = await handler.getFileMetadata('non-existent', 'file.bin');
      expect(metadata).toBeNull();
    });
  });

  describe('generatePreview', () => {
    it('should return preview for images', async () => {
      const projectId = 'proj-005';
      const fileName = 'image.png';
      const buffer = Buffer.from([0x89, 0x50, 0x4E, 0x47]);

      await handler.storeBinaryFile(projectId, fileName, buffer);
      const preview = await handler.generatePreview(projectId, fileName);

      expect(preview?.type).toBe('image');
      expect(preview?.url).toContain('image.png');
    });

    it('should return generic preview for non-images', async () => {
      const projectId = 'proj-006';
      const fileName = 'archive.zip';
      const buffer = Buffer.from('PK\x03\x04');

      await handler.storeBinaryFile(projectId, fileName, buffer);
      const preview = await handler.generatePreview(projectId, fileName);

      expect(preview?.type).toBe('binary');
      expect(preview?.message).toContain('Binary file');
    });
  });
});
