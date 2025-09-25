import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

export const withETag = (hashSource: (req: Request, body: any) => string) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const send = res.send.bind(res);
    res.send = (body?: any): Response => {
      try {
        const source = hashSource(req, body);
        const etag = 'W/"' + crypto.createHash('sha1').update(source).digest('hex') + '"';
        res.setHeader('ETag', etag);
        const ifNoneMatch = req.headers['if-none-match'];
        if (ifNoneMatch && ifNoneMatch === etag) {
          res.statusCode = 304;
          return send();
        }
      } catch {}
      return send(body);
    } as any;
    next();
  };
};


