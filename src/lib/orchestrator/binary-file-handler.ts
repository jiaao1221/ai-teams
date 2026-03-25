import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
import { createHash } from 'crypto';

export interface BinaryFileMetadata {
  fileName: string;
  projectId: string;
  mimeType: string;
  size: number;
  hash: string;
  isBinary: boolean;
  storedAt: string;
}

export interface FilePreview {
  type: 'image' | 'binary' | 'text';
  url?: string;
  message?: string;
}

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.svg', '.ico', '.webp',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip', '.tar', '.gz', '.bz2', '.7z', '.rar',
  '.mp3', '.mp4', '.avi', '.mov', '.wav', '.flac',
  '.exe', '.dll', '.so', '.dylib',
  '.ttf', '.otf', '.woff', '.woff2', '.eot',
  '.sqlite', '.db', '.bin', '.dat',
]);

const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.svg', '.ico', '.webp',
]);

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export class BinaryFileHandler {
  private metadataStore: Map<string, BinaryFileMetadata> = new Map();

  constructor(private baseDir: string) {}

  private getStorageDir(projectId: string): string {
    return join(this.baseDir, 'artifacts', projectId, 'binaries');
  }

  private getFilePath(projectId: string, fileName: string): string {
    const safeName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    return join(this.getStorageDir(projectId), safeName);
  }

  private getMetadataKey(projectId: string, fileName: string): string {
    return `${projectId}:${fileName}`;
  }

  /**
   * Detect file type based on extension
   */
  detectFileType(fileName: string): 'text' | 'binary' {
    const ext = extname(fileName).toLowerCase();
    return BINARY_EXTENSIONS.has(ext) ? 'binary' : 'text';
  }

  /**
   * Check if file is an image
   */
  isImage(fileName: string): boolean {
    const ext = extname(fileName).toLowerCase();
    return IMAGE_EXTENSIONS.has(ext);
  }

  /**
   * Get MIME type from file extension
   */
  getMimeType(fileName: string): string {
    const ext = extname(fileName).toLowerCase();
    return MIME_TYPES[ext] || 'application/octet-stream';
  }

  /**
   * Compute hash for binary content
   */
  private computeHash(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Store binary file
   */
  async storeBinaryFile(
    projectId: string,
    fileName: string,
    buffer: Buffer
  ): Promise<BinaryFileMetadata> {
    const storageDir = this.getStorageDir(projectId);
    mkdirSync(storageDir, { recursive: true });

    const filePath = this.getFilePath(projectId, fileName);
    const hash = this.computeHash(buffer);
    const mimeType = this.getMimeType(fileName);

    // Write binary content to filesystem
    writeFileSync(filePath, buffer);

    // Store metadata
    const metadata: BinaryFileMetadata = {
      fileName,
      projectId,
      mimeType,
      size: buffer.length,
      hash,
      isBinary: true,
      storedAt: new Date().toISOString(),
    };

    this.metadataStore.set(this.getMetadataKey(projectId, fileName), metadata);

    // Also store metadata to disk for persistence
    const metaPath = `${filePath}.meta.json`;
    writeFileSync(metaPath, JSON.stringify(metadata, null, 2));

    return metadata;
  }

  /**
   * Retrieve binary file content
   */
  async retrieveBinaryFile(projectId: string, fileName: string): Promise<Buffer | null> {
    const filePath = this.getFilePath(projectId, fileName);

    if (!existsSync(filePath)) {
      return null;
    }

    return readFileSync(filePath);
  }

  /**
   * Get file metadata
   */
  async getFileMetadata(projectId: string, fileName: string): Promise<BinaryFileMetadata | null> {
    const key = this.getMetadataKey(projectId, fileName);

    // Check in-memory cache first
    if (this.metadataStore.has(key)) {
      return this.metadataStore.get(key)!;
    }

    // Try to load from disk
    const filePath = this.getFilePath(projectId, fileName);
    const metaPath = `${filePath}.meta.json`;

    if (!existsSync(metaPath)) {
      return null;
    }

    const metadata = JSON.parse(readFileSync(metaPath, 'utf-8')) as BinaryFileMetadata;
    this.metadataStore.set(key, metadata);
    return metadata;
  }

  /**
   * Generate preview for binary file
   */
  async generatePreview(projectId: string, fileName: string): Promise<FilePreview | null> {
    const metadata = await this.getFileMetadata(projectId, fileName);

    if (!metadata) {
      return null;
    }

    if (this.isImage(fileName)) {
      return {
        type: 'image',
        url: `/artifacts/${projectId}/binaries/${fileName}`,
      };
    }

    return {
      type: 'binary',
      message: `Binary file (${metadata.mimeType}, ${this.formatSize(metadata.size)}) - not shown`,
    };
  }

  /**
   * Format file size for display
   */
  private formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
}
