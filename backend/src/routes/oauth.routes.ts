import { Router } from 'express';
import { OAuthController } from '@/controllers/oauth.controller';

const router = Router();

router.post('/token', OAuthController.token);
router.get('/authorize', OAuthController.authorize);
router.post('/exchange', OAuthController.exchange);

export default router;


