import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../env.js';

export class StorageService {
  private uploadDir: string;

  constructor() {
    this.uploadDir = path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);
    this.ensureDirectoryExists();
  }

  private async ensureDirectoryExists() {
    try {
      await fs.access(this.uploadDir);
    } catch {
      await fs.mkdir(this.uploadDir, { recursive: true });
    }
  }

  async saveFile(buffer: Buffer, originalName: string): Promise<string> {
    const ext = path.extname(originalName);
    const fileName = `${uuidv4()}${ext}`;
    const filePath = path.join(this.uploadDir, fileName);
    
    await fs.writeFile(filePath, buffer);
    return fileName; // This is our internal "s3Key" equivalent for local storage
  }

  async getFile(fileName: string): Promise<Buffer> {
    const filePath = path.join(this.uploadDir, fileName);
    return await fs.readFile(filePath);
  }
}

export const storage = new StorageService();
