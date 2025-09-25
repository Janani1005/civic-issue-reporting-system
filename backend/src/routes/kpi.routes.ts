import { Router } from 'express';
import { KPIController } from '@/controllers/kpi.controller';
import { adminOnly, authenticateToken } from '@/middleware/auth.middleware';

const router = Router();

router.get('/overview', authenticateToken, adminOnly, KPIController.overview);
router.get('/verification', authenticateToken, adminOnly, KPIController.verificationMetrics);
router.get('/timeseries', authenticateToken, adminOnly, KPIController.timeSeries);
router.get('/segments', authenticateToken, adminOnly, KPIController.segments);

export default router;


