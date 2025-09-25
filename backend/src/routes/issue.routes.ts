import { Router } from 'express';
import { IssueController } from '@/controllers/issue.controller';
import { authenticateToken, optionalAuth, moderatorOrAdmin, adminOnly } from '@/middleware/auth.middleware';
import { issueSubmissionRateLimit, generalRateLimit } from '@/middleware/rate-limit.middleware';
import { body, param, query } from 'express-validator';
import { UploadController, upload } from '@/controllers/upload.controller';

const router = Router();

// Validation rules
const createIssueValidation = [
  body('title').notEmpty().withMessage('Title is required').isLength({ min: 5, max: 200 }),
  body('description').notEmpty().withMessage('Description is required').isLength({ min: 10, max: 2000 }),
  body('category').isIn(['infrastructure', 'sanitation', 'water', 'electricity', 'roads', 'transport', 'health', 'education', 'safety', 'environment', 'other']),
  body('subcategory').optional().isLength({ max: 100 }),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent', 'critical']),
  body('location.latitude').isFloat({ min: -90, max: 90 }).withMessage('Valid latitude required'),
  body('location.longitude').isFloat({ min: -180, max: 180 }).withMessage('Valid longitude required'),
  body('location.address').notEmpty().withMessage('Address is required'),
  body('location.ward').optional().isLength({ max: 100 }),
  body('location.zone').optional().isLength({ max: 100 }),
  body('isPublic').optional().isBoolean(),
  body('isAnonymous').optional().isBoolean(),
  body('consentForPublicUse').optional().isBoolean(),
  body('tags').optional().isArray(),
  body('department').optional().isLength({ max: 100 }),
];

const updateStatusValidation = [
  param('id').isUUID().withMessage('Valid issue ID required'),
  body('status').isIn(['reported', 'verified', 'in_progress', 'resolved', 'closed', 'reopened', 'escalated', 'duplicate', 'invalid']),
  body('comment').optional().isLength({ max: 1000 }),
];

const assignIssueValidation = [
  param('id').isUUID().withMessage('Valid issue ID required'),
  body('assigneeId').isUUID().withMessage('Valid assignee ID required'),
];

const addCommentValidation = [
  param('id').isUUID().withMessage('Valid issue ID required'),
  body('comment').notEmpty().withMessage('Comment is required').isLength({ min: 1, max: 1000 }),
  body('isPublic').optional().isBoolean(),
];

const markDuplicateValidation = [
  param('id').isUUID().withMessage('Valid issue ID required'),
  body('duplicateOfId').isUUID().withMessage('Valid duplicate issue ID required'),
];

const mergeIssuesValidation = [
  body('sourceIssueId').isUUID().withMessage('Valid source issue ID required'),
  body('targetIssueId').isUUID().withMessage('Valid target issue ID required'),
];

// Public routes
router.get('/stats', IssueController.getIssueStats);
router.get('/:id', IssueController.getIssueById);
router.get('/:id/timeline', IssueController.getIssueTimeline);
router.get('/', optionalAuth, IssueController.getIssues);

// Protected routes
router.post(
  '/',
  authenticateToken,
  issueSubmissionRateLimit,
  createIssueValidation,
  IssueController.createIssue
);

router.put(
  '/:id/status',
  authenticateToken,
  moderatorOrAdmin,
  generalRateLimit,
  updateStatusValidation,
  IssueController.updateIssueStatus
);

router.put(
  '/:id/assign',
  authenticateToken,
  moderatorOrAdmin,
  generalRateLimit,
  assignIssueValidation,
  IssueController.assignIssue
);

router.post(
  '/:id/comments',
  authenticateToken,
  generalRateLimit,
  addCommentValidation,
  IssueController.addComment
);

router.put(
  '/:id/duplicate',
  authenticateToken,
  moderatorOrAdmin,
  generalRateLimit,
  markDuplicateValidation,
  IssueController.markAsDuplicate
);

router.post(
  '/merge',
  authenticateToken,
  adminOnly,
  generalRateLimit,
  mergeIssuesValidation,
  IssueController.mergeIssues
);

export default router;

// Extended actions
router.put(
  '/:id/reopen',
  authenticateToken,
  generalRateLimit,
  [param('id').isUUID(), body('comment').optional().isLength({ max: 1000 })],
  IssueController.reopenIssue
);

router.put(
  '/:id/verify',
  authenticateToken,
  moderatorOrAdmin,
  generalRateLimit,
  [param('id').isUUID(), body('comment').optional().isLength({ max: 1000 })],
  IssueController.verifyIssue
);

router.post(
  '/:id/votes',
  authenticateToken,
  generalRateLimit,
  [
    param('id').isUUID(),
    body('voteType').isIn(['severity', 'legitimacy', 'priority']),
    body('value').isInt({ min: 1, max: 5 }),
    body('comment').optional().isLength({ max: 500 }),
  ],
  IssueController.addVote
);

router.post(
  '/:id/proof',
  authenticateToken,
  moderatorOrAdmin,
  generalRateLimit,
  upload.single('image'),
  IssueController.uploadProofOfFix
);
