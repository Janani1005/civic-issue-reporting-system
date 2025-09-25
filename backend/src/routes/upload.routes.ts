import { Router } from 'express';
import { UploadController, upload } from '@/controllers/upload.controller';
import { authenticateToken } from '@/middleware/auth.middleware';
import { generalRateLimit } from '@/middleware/rate-limit.middleware';

const router = Router();

router.post(
  '/image',
  authenticateToken,
  generalRateLimit,
  upload.single('image'),
  UploadController.uploadIssueImage
);

router.post(
  '/images',
  authenticateToken,
  generalRateLimit,
  upload.array('images', 5),
  UploadController.uploadIssueImages
);

router.get('/image/:imageId', UploadController.getImage);
router.get('/compare/:image1Id/:image2Id', UploadController.compareImages);
router.get('/hash/:imageId', UploadController.generateImageHash);

export default router;


