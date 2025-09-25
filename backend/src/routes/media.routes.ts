import { Router } from 'express';
import { MediaController } from '@/controllers/media.controller';
import { authenticateToken } from '@/middleware/auth.middleware';

const router = Router();

router.get('/sign', authenticateToken, MediaController.sign);
router.get('/:kind/:filename', MediaController.serve);

export default router;


