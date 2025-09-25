import { Router } from 'express';
import { MapController } from '@/controllers/map.controller';
import { withETag } from '@/middleware/etag.middleware';
import { withCache } from '@/middleware/cache.middleware';

const router = Router();

router.get('/clusters', withCache(60), withETag((req, body) => `clusters:${req.url}:${JSON.stringify(body).length}`), MapController.clusters);
router.get('/heatmap', withCache(60), withETag((req, body) => `heatmap:${req.url}:${JSON.stringify(body).length}`), MapController.heatmap);

export default router;


