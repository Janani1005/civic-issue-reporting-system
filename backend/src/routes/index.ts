import { Router } from 'express';
import issueRoutes from '@/routes/issue.routes';
import uploadRoutes from '@/routes/upload.routes';
import exportRoutes from '@/routes/export.routes';
import oauthRoutes from '@/routes/oauth.routes';
import open311Routes from '@/routes/open311.routes';
import kpiRoutes from '@/routes/kpi.routes';
import mapRoutes from '@/routes/map.routes';
import mediaRoutes from '@/routes/media.routes';

const router = Router();

router.use('/issues', issueRoutes);
router.use('/uploads', uploadRoutes);
router.use('/export', exportRoutes);
router.use('/oauth', oauthRoutes);
router.use('/open311', open311Routes);
router.use('/kpi', kpiRoutes);
router.use('/map', mapRoutes);
router.use('/media', mediaRoutes);

export default router;


