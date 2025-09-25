import { Router } from 'express';
import { ExportController } from '@/controllers/export.controller';

const router = Router();

router.get('/csv', ExportController.exportCSV);
router.get('/geojson', ExportController.exportGeoJSON);

export default router;


