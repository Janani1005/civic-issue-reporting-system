import { Request, Response } from 'express';
import path from 'path';
import { MediaService } from '@/services/media.service';
import jwt from 'jsonwebtoken';
import { config } from '@/config';
import { OAuthService } from '@/services/oauth.service';

export class MediaController {
  static async sign(req: Request, res: Response): Promise<void> {
    const { filename, kind = 'redacted', ttl = 300 } = req.query as any;
    if (!filename) {
      res.status(400).json({ success: false, error: 'filename required' });
      return;
    }
    const resourcePath = `/api/media/${kind}/${filename}`;
    const signed = MediaService.signUrl({ resourcePath, ttlSeconds: parseInt(ttl) });
    res.json({ success: true, data: signed });
  }

  static async serve(req: Request, res: Response): Promise<void> {
    try {
      const { kind, filename } = req.params as any;
      const { expires, sig } = req.query as any;
      const resourcePath = `/api/media/${kind}/${filename}`;
      const hasValidSignature = expires && sig && MediaService.verifySignature(resourcePath, parseInt(expires), String(sig));

      let authorized = Boolean(hasValidSignature);

      if (!authorized) {
        // Try JWT role-based access
        const authHeader = req.headers.authorization;
        const token = authHeader && authHeader.split(' ')[1];
        if (token) {
          try {
            const decoded = jwt.verify(token, config.jwt.secret) as any;
            const role = decoded.role as string;
            if (['admin', 'moderator', 'municipal_official'].includes(role)) {
              authorized = true;
            }
          } catch {}

          // Try OAuth access token with scope
          if (!authorized) {
            const oauth = await OAuthService.validateAccessToken(token!);
            if (oauth && (oauth.scope || '').split(' ').includes('media:read')) {
              authorized = true;
            }
          }
        }
      }

      if (!authorized) {
        res.status(403).json({ success: false, error: 'Forbidden' });
        return;
      }
      const abs = await MediaService.getFileAbsolutePath(kind, filename);
      res.sendFile(path.resolve(abs));
    } catch (e: any) {
      res.status(404).json({ success: false, error: 'File not found' });
    }
  }
}


