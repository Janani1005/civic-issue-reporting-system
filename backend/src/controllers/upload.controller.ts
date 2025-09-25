import { Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { ComputerVisionService } from '@/services/computer-vision.service';
import { IssueAttachment } from '@/types';
import { config } from '@/config';
import { AuthenticatedRequest } from '@/middleware/auth.middleware';
import { validationResult } from 'express-validator';

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.upload.uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}_${Date.now()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  if (config.upload.allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`File type ${file.mimetype} not allowed`));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.upload.maxFileSize,
  },
});

export class UploadController {
  /**
   * Upload and process image for issue
   */
  static async uploadIssueImage(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({
          success: false,
          error: 'No file uploaded',
        });
        return;
      }

      const { issueId, redactFaces = true, redactPlates = true, redactText = false } = req.body;

      // Validate image
      const validation = await ComputerVisionService.validateImage(req.file.path);
      if (!validation.isValid) {
        res.status(400).json({
          success: false,
          error: validation.error,
        });
        return;
      }

      // Process image for redaction
      const redactionResult = await ComputerVisionService.processImageForRedaction(
        req.file.path,
        {
          redactFaces: redactFaces === 'true',
          redactPlates: redactPlates === 'true',
          redactText: redactText === 'true',
          generateThumbnail: true,
        }
      );

      // Create attachment record
      const attachment: IssueAttachment = {
        id: uuidv4(),
        issueId: issueId || null,
        filename: path.basename(redactionResult.redactedPath),
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        url: `/uploads/redacted/${path.basename(redactionResult.redactedPath)}`,
        thumbnailUrl: redactionResult.thumbnailPath 
          ? `/uploads/thumbnails/${path.basename(redactionResult.thumbnailPath)}`
          : undefined,
        isRedacted: true,
        redactedUrl: `/uploads/redacted/${path.basename(redactionResult.redactedPath)}`,
        hash: redactionResult.hash,
        uploadedAt: new Date(),
        metadata: {
          width: validation.metadata?.width,
          height: validation.metadata?.height,
          redactionData: redactionResult.redactionData,
        },
      };

      // Clean up original file
      await ComputerVisionService.cleanupTempFiles([req.file.path]);

      res.json({
        success: true,
        data: attachment,
        message: 'Image uploaded and processed successfully',
      });
    } catch (error: any) {
      // Clean up uploaded file on error
      if (req.file) {
        await ComputerVisionService.cleanupTempFiles([req.file.path]);
      }

      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Upload multiple images for issue
   */
  static async uploadIssueImages(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      if (!req.files || (req.files as Express.Multer.File[]).length === 0) {
        res.status(400).json({
          success: false,
          error: 'No files uploaded',
        });
        return;
      }

      const files = req.files as Express.Multer.File[];
      const { issueId, redactFaces = true, redactPlates = true, redactText = false } = req.body;

      const attachments: IssueAttachment[] = [];
      const errors: string[] = [];

      for (const file of files) {
        try {
          // Validate image
          const validation = await ComputerVisionService.validateImage(file.path);
          if (!validation.isValid) {
            errors.push(`${file.originalname}: ${validation.error}`);
            continue;
          }

          // Process image for redaction
          const redactionResult = await ComputerVisionService.processImageForRedaction(
            file.path,
            {
              redactFaces: redactFaces === 'true',
              redactPlates: redactPlates === 'true',
              redactText: redactText === 'true',
              generateThumbnail: true,
            }
          );

          // Create attachment record
          const attachment: IssueAttachment = {
            id: uuidv4(),
            issueId: issueId || null,
            filename: path.basename(redactionResult.redactedPath),
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            url: `/uploads/redacted/${path.basename(redactionResult.redactedPath)}`,
            thumbnailUrl: redactionResult.thumbnailPath 
              ? `/uploads/thumbnails/${path.basename(redactionResult.thumbnailPath)}`
              : undefined,
            isRedacted: true,
            redactedUrl: `/uploads/redacted/${path.basename(redactionResult.redactedPath)}`,
            hash: redactionResult.hash,
            uploadedAt: new Date(),
            metadata: {
              width: validation.metadata?.width,
              height: validation.metadata?.height,
              redactionData: redactionResult.redactionData,
            },
          };

          attachments.push(attachment);

          // Clean up original file
          await ComputerVisionService.cleanupTempFiles([file.path]);
        } catch (error: any) {
          errors.push(`${file.originalname}: ${error.message}`);
          // Clean up file on error
          await ComputerVisionService.cleanupTempFiles([file.path]);
        }
      }

      res.json({
        success: true,
        data: {
          attachments,
          errors: errors.length > 0 ? errors : undefined,
        },
        message: `Successfully processed ${attachments.length} images`,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Get image by ID
   */
  static async getImage(req: Request, res: Response): Promise<void> {
    try {
      const { imageId } = req.params;
      const { type = 'redacted' } = req.query; // 'original', 'redacted', 'thumbnail'

      // In a real implementation, you would fetch from database
      // and serve the appropriate image file
      
      let imagePath: string;
      switch (type) {
        case 'original':
          imagePath = path.join(config.upload.uploadPath, `${imageId}.jpg`);
          break;
        case 'thumbnail':
          imagePath = path.join(config.upload.uploadPath, 'thumbnails', `${imageId}_thumb.jpg`);
          break;
        case 'redacted':
        default:
          imagePath = path.join(config.upload.uploadPath, 'redacted', `${imageId}_redacted.jpg`);
          break;
      }

      // Check if file exists
      const fs = await import('fs/promises');
      try {
        await fs.access(imagePath);
        res.sendFile(path.resolve(imagePath));
      } catch {
        res.status(404).json({
          success: false,
          error: 'Image not found',
        });
      }
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Compare images for similarity
   */
  static async compareImages(req: Request, res: Response): Promise<void> {
    try {
      const { image1Id, image2Id } = req.params;

      // In a real implementation, you would get the actual file paths from database
      const image1Path = path.join(config.upload.uploadPath, 'redacted', `${image1Id}_redacted.jpg`);
      const image2Path = path.join(config.upload.uploadPath, 'redacted', `${image2Id}_redacted.jpg`);

      const similarity = await ComputerVisionService.compareImages(image1Path, image2Path);

      res.json({
        success: true,
        data: {
          similarity,
          isDuplicate: similarity > 0.8, // 80% similarity threshold
        },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Generate perceptual hash for image
   */
  static async generateImageHash(req: Request, res: Response): Promise<void> {
    try {
      const { imageId } = req.params;

      const imagePath = path.join(config.upload.uploadPath, 'redacted', `${imageId}_redacted.jpg`);
      const hash = await ComputerVisionService.generatePerceptualHash(imagePath);

      res.json({
        success: true,
        data: {
          imageId,
          perceptualHash: hash,
        },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }
}
