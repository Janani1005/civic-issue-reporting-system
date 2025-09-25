import { Router } from 'express';
import { Open311Controller } from '@/controllers/open311.controller';
import { apiKeyRateLimit } from '@/middleware/rate-limit.middleware';
import { withETag } from '@/middleware/etag.middleware';
import { withCache } from '@/middleware/cache.middleware';

const router = Router();

router.get('/services', apiKeyRateLimit, withCache(120), withETag((req, body) => `services:${JSON.stringify(body).length}`), Open311Controller.listServices);
router.get('/requests', apiKeyRateLimit, withCache(60), withETag((req, body) => `requests:${JSON.stringify(body).length}:${req.url}`), Open311Controller.listRequests);
router.post('/requests', apiKeyRateLimit, Open311Controller.postRequest);
router.get('/export.csv', Open311Controller.exportPublicCSV);

export default router;


