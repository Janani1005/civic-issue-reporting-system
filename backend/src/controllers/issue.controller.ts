import { Request, Response } from 'express';
import { IssueService } from '@/services/issue.service';
import { DeviceFingerprintService } from '@/services/device-fingerprint.service';
import { AuthenticatedRequest } from '@/middleware/auth.middleware';
import { IssueCategory, IssuePriority, IssueStatus } from '@/types';
import { validationResult } from 'express-validator';
import { AntiAbuseService } from '@/services/anti-abuse.service';

export class IssueController {
  /**
   * Create a new issue
   */
  static async createIssue(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors.array(),
        });
        return;
      }

      const {
        title,
        description,
        category,
        subcategory,
        priority = IssuePriority.MEDIUM,
        location,
        isPublic = true,
        isAnonymous = false,
        consentForPublicUse = false,
        tags = [],
        department,
      } = req.body;

      // Get device fingerprint for anti-abuse
      const deviceFingerprint = req.headers['x-device-fingerprint'] as string;
      if (deviceFingerprint) {
        // Check for suspicious activity
        const duplicateCount = await DeviceFingerprintService.checkDuplicateSubmissions(
          deviceFingerprint,
          24 * 60 * 60 * 1000 // 24 hours
        );

        if (duplicateCount > 5) {
          res.status(429).json({
            success: false,
            error: 'Too many submissions from this device. Please try again later.',
          });
          return;
        }
      }

      // Velocity anomaly detection
      const velocity = await AntiAbuseService.detectVelocityAnomaly({
        userId: req.user!.id,
        deviceFingerprint,
        current: { latitude: location.latitude, longitude: location.longitude },
      });

      if (velocity.isAnomalous) {
        res.status(400).json({
          success: false,
          error: 'Suspicious location velocity detected. Please retry with valid GPS.',
        });
        return;
      }

      const issue = await IssueService.createIssue({
        title,
        description,
        category,
        subcategory,
        priority,
        location,
        reporterId: req.user!.id,
        isPublic,
        isAnonymous,
        consentForPublicUse,
        tags,
        department,
      });

      res.status(201).json({
        success: true,
        data: issue,
        message: 'Issue created successfully',
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Get issue by ID
   */
  static async getIssueById(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const includePrivate = req.query.includePrivate === 'true';

      const issue = await IssueService.getIssueById(id, includePrivate);
      if (!issue) {
        res.status(404).json({
          success: false,
          error: 'Issue not found',
        });
        return;
      }

      // ETag and Last-Modified headers
      const lastModified = new Date(issue.updatedAt || issue.createdAt);
      const etag = `W/"issue-${issue.id}-${lastModified.getTime()}"`;
      res.setHeader('ETag', etag);
      res.setHeader('Last-Modified', lastModified.toUTCString());

      const ifNoneMatch = req.headers['if-none-match'];
      const ifModifiedSince = req.headers['if-modified-since'] ? new Date(String(req.headers['if-modified-since'])) : undefined;
      if ((ifNoneMatch && ifNoneMatch === etag) || (ifModifiedSince && lastModified <= ifModifiedSince)) {
        res.status(304).end();
        return;
      }

      res.json({
        success: true,
        data: issue,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Reopen issue
   */
  static async reopenIssue(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const issue = await IssueService.reopenIssue(id, req.user!.id, comment);
      res.json({ success: true, data: issue, message: 'Issue reopened successfully' });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  }

  /**
   * Verify issue (moderator/admin)
   */
  static async verifyIssue(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const issue = await IssueService.verifyIssue(id, req.user!.id, comment);
      res.json({ success: true, data: issue, message: 'Issue verified successfully' });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  }

  /**
   * Add community vote
   */
  static async addVote(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ success: false, error: 'Validation failed', details: errors.array() });
        return;
      }

      const { id } = req.params;
      const { voteType, value, comment } = req.body;
      await IssueService.addCommunityVote({
        issueId: id,
        voterId: req.user!.id,
        voterType: 'citizen',
        voteType,
        value,
        comment,
      });

      res.json({ success: true, message: 'Vote recorded' });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  }

  /**
   * Upload proof-of-fix image
   */
  static async uploadProofOfFix(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, error: 'No file uploaded' });
        return;
      }

      const { id } = req.params;
      await IssueService.attachProofOfFix({
        issueId: id,
        actorId: req.user!.id,
        filePath: req.file.path,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        makePublic: true,
      });

      res.json({ success: true, message: 'Proof-of-fix uploaded' });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  }

  /**
   * Get issues with filtering and pagination
   */
  static async getIssues(req: Request, res: Response): Promise<void> {
    try {
      const {
        page = 1,
        limit = 20,
        sortBy = 'created_at',
        sortOrder = 'desc',
        q,
        category,
        status,
        priority,
        dateFrom,
        dateTo,
        latitude,
        longitude,
        radius = 10, // km
      } = req.query;

      const searchQuery = {
        page: parseInt(page as string),
        limit: parseInt(limit as string),
        sortBy: sortBy as string,
        sortOrder: sortOrder as 'asc' | 'desc',
        q: q as string,
        category: category as IssueCategory,
        status: status as IssueStatus,
        priority: priority as IssuePriority,
        dateFrom: dateFrom as string,
        dateTo: dateTo as string,
        location: latitude && longitude ? {
          latitude: parseFloat(latitude as string),
          longitude: parseFloat(longitude as string),
          radius: parseFloat(radius as string),
        } : undefined,
      };

      const result = await IssueService.getIssues(searchQuery);

      // Compute list ETag/Last-Modified (use newest updatedAt of page)
      const latest = (result.data || []).reduce((acc: Date | null, it: any) => {
        const d = new Date(it.updatedAt || it.createdAt);
        return !acc || d > acc ? d : acc;
      }, null as Date | null);
      const etagBase = JSON.stringify({ page: result.pagination?.page, limit: result.pagination?.limit, total: result.pagination?.total, q: searchQuery });
      const etagSuffix = latest ? latest.getTime() : 0;
      const etag = `W/"issues-${Buffer.from(etagBase).toString('base64')}-${etagSuffix}"`;

      if (latest) {
        res.setHeader('Last-Modified', latest.toUTCString());
      }
      res.setHeader('ETag', etag);

      const ifNoneMatch = req.headers['if-none-match'];
      const ifModifiedSince = req.headers['if-modified-since'] ? new Date(String(req.headers['if-modified-since'])) : undefined;
      if ((ifNoneMatch && ifNoneMatch === etag) || (ifModifiedSince && latest && latest <= ifModifiedSince)) {
        res.status(304).end();
        return;
      }

      res.json(result);
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Update issue status
   */
  static async updateIssueStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors.array(),
        });
        return;
      }

      const { id } = req.params;
      const { status, comment } = req.body;

      const issue = await IssueService.updateIssueStatus(
        id,
        status,
        req.user!.id,
        comment
      );

      res.json({
        success: true,
        data: issue,
        message: 'Issue status updated successfully',
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Assign issue to user
   */
  static async assignIssue(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors.array(),
        });
        return;
      }

      const { id } = req.params;
      const { assigneeId } = req.body;

      const issue = await IssueService.assignIssue(id, assigneeId, req.user!.id);

      res.json({
        success: true,
        data: issue,
        message: 'Issue assigned successfully',
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Add comment to issue
   */
  static async addComment(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors.array(),
        });
        return;
      }

      const { id } = req.params;
      const { comment, isPublic = true } = req.body;

      await IssueService.addComment(id, comment, req.user!.id, isPublic);

      res.json({
        success: true,
        message: 'Comment added successfully',
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Get issue timeline
   */
  static async getIssueTimeline(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      const timeline = await IssueService.getIssueTimeline(id);

      res.json({
        success: true,
        data: timeline,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Mark issue as duplicate
   */
  static async markAsDuplicate(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors.array(),
        });
        return;
      }

      const { id } = req.params;
      const { duplicateOfId } = req.body;

      const issue = await IssueService.markAsDuplicate(id, duplicateOfId, req.user!.id);

      res.json({
        success: true,
        data: issue,
        message: 'Issue marked as duplicate successfully',
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Merge issues
   */
  static async mergeIssues(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors.array(),
        });
        return;
      }

      const { sourceIssueId, targetIssueId } = req.body;

      const issue = await IssueService.mergeIssues(
        sourceIssueId,
        targetIssueId,
        req.user!.id
      );

      res.json({
        success: true,
        data: issue,
        message: 'Issues merged successfully',
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Get issue statistics
   */
  static async getIssueStats(req: Request, res: Response): Promise<void> {
    try {
      const { db } = await import('@/config/database');

      // Get basic statistics
      const [
        totalIssues,
        resolvedIssues,
        inProgressIssues,
        escalatedIssues,
        categoryStats,
        priorityStats,
        statusStats,
      ] = await Promise.all([
        db('issues').count('* as count').first(),
        db('issues').where('status', IssueStatus.RESOLVED).count('* as count').first(),
        db('issues').where('status', IssueStatus.IN_PROGRESS).count('* as count').first(),
        db('issues').where('status', IssueStatus.ESCALATED).count('* as count').first(),
        db('issues')
          .select('category')
          .count('* as count')
          .groupBy('category'),
        db('issues')
          .select('priority')
          .count('* as count')
          .groupBy('priority'),
        db('issues')
          .select('status')
          .count('* as count')
          .groupBy('status'),
      ]);

      const stats = {
        total: parseInt(totalIssues?.count as string) || 0,
        resolved: parseInt(resolvedIssues?.count as string) || 0,
        inProgress: parseInt(inProgressIssues?.count as string) || 0,
        escalated: parseInt(escalatedIssues?.count as string) || 0,
        byCategory: categoryStats.map((stat: any) => ({
          category: stat.category,
          count: parseInt(stat.count),
        })),
        byPriority: priorityStats.map((stat: any) => ({
          priority: stat.priority,
          count: parseInt(stat.count),
        })),
        byStatus: statusStats.map((stat: any) => ({
          status: stat.status,
          count: parseInt(stat.count),
        })),
      };

      res.json({
        success: true,
        data: stats,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }
}
