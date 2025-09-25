import { Request, Response, NextFunction } from 'express';
import { getRedis } from '@/services/cache.service';

export const withCache = (ttlSeconds: number = 60) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const redis = await getRedis();
      const key = `cache:${req.method}:${req.originalUrl}`;
      const cached = await redis.get(key);
      if (cached) {
        res.setHeader('X-Cache', 'HIT');
        res.setHeader('Cache-Control', `public, max-age=${ttlSeconds}`);
        res.type('application/json');
        res.send(cached);
        return;
      }

      const originalSend = res.send.bind(res);
      res.send = (body?: any): Response => {
        try {
          // Only cache successful JSON responses
          if (res.statusCode >= 200 && res.statusCode < 300 && typeof body === 'string') {
            redis.setEx(key, ttlSeconds, body).catch(() => {});
            res.setHeader('X-Cache', 'MISS');
            res.setHeader('Cache-Control', `public, max-age=${ttlSeconds}`);
          }
        } catch {}
        return originalSend(body);
      } as any;

      next();
    } catch {
      next();
    }
  };
};


