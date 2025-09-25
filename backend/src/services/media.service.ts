import crypto from 'crypto';
import path from 'path';
import fs from 'fs/promises';
import { config } from '@/config';

export class MediaService {
  static signUrl(params: { resourcePath: string; ttlSeconds?: number }): { url: string; expires: number; signature: string } {
    const expires = Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 300);
    const payload = `${params.resourcePath}|${expires}`;
    const signature = crypto.createHmac('sha256', config.security.sessionSecret).update(payload).digest('hex');
    const url = `${params.resourcePath}?expires=${expires}&sig=${signature}`;
    return { url, expires, signature };
  }

  static verifySignature(resourcePath: string, expires: number, sig: string): boolean {
    if (expires < Math.floor(Date.now() / 1000)) return false;
    const payload = `${resourcePath}|${expires}`;
    const expected = crypto.createHmac('sha256', config.security.sessionSecret).update(payload).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
  }

  static async getFileAbsolutePath(kind: 'redacted' | 'thumbnails', filename: string): Promise<string> {
    const base = path.resolve(config.upload.uploadPath, kind);
    const abs = path.join(base, filename);
    await fs.access(abs);
    return abs;
  }
}


