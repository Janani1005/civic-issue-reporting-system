import { db } from '@/config/database';
import { Issue, IssueCategory, IssuePriority, IssueStatus, TimelineEvent, TimelineEventType, SearchQuery, APIResponse } from '@/types';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs/promises';
import { ComputerVisionService } from '@/services/computer-vision.service';

export class IssueService {
  /**
   * Create a new issue
   */
  static async createIssue(issueData: {
    title: string;
    description: string;
    category: IssueCategory;
    subcategory?: string;
    priority: IssuePriority;
    location: {
      latitude: number;
      longitude: number;
      address: string;
      ward?: string;
      zone?: string;
    };
    reporterId: string;
    isPublic: boolean;
    isAnonymous: boolean;
    consentForPublicUse: boolean;
    tags?: string[];
    department?: string;
  }): Promise<Issue> {
    const {
      title,
      description,
      category,
      subcategory,
      priority,
      location,
      reporterId,
      isPublic,
      isAnonymous,
      consentForPublicUse,
      tags = [],
      department,
    } = issueData;

    // Generate hash for deduplication
    const hash = this.generateIssueHash({
      title,
      description,
      category,
      location,
      reporterId,
    });

    // Check for potential duplicates
    const duplicate = await this.findDuplicateIssue(hash, location, 48); // 48 hours window
    if (duplicate) {
      throw new Error('A similar issue has already been reported recently');
    }

    const issueId = uuidv4();

    // Create issue
    const [issue] = await db('issues')
      .insert({
        id: issueId,
        title,
        description,
        category,
        subcategory,
        priority,
        status: IssueStatus.REPORTED,
        location: `POINT(${location.longitude} ${location.latitude})`,
        address: location.address,
        ward: location.ward,
        zone: location.zone,
        reporter_id: reporterId,
        is_public: isPublic,
        is_anonymous: isAnonymous,
        consent_for_public_use: consentForPublicUse,
        tags: JSON.stringify(tags),
        department,
        hash,
        created_at: new Date(),
        updated_at: new Date(),
        reported_at: new Date(),
      })
      .returning('*');

    // Create timeline event
    await this.createTimelineEvent({
      issueId,
      type: TimelineEventType.CREATED,
      title: 'Issue Reported',
      description: 'Issue has been reported and is awaiting verification',
      actorId: reporterId,
      actorType: 'user',
      isPublic: true,
    });

    return this.mapIssue(issue);
  }

  /**
   * Get issue by ID
   */
  static async getIssueById(id: string, includePrivate: boolean = false): Promise<Issue | null> {
    const query = db('issues').where('id', id);
    
    if (!includePrivate) {
      query.where('is_public', true);
    }

    const issue = await query.first();
    return issue ? this.mapIssue(issue) : null;
  }

  /**
   * Get issues with pagination and filtering
   */
  static async getIssues(query: SearchQuery): Promise<APIResponse<Issue[]>> {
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
      location,
    } = query;

    const offset = (page - 1) * limit;

    let dbQuery = db('issues')
      .select('*')
      .where('is_public', true);

    // Text search
    if (q) {
      dbQuery = dbQuery.where(function() {
        this.where('title', 'ilike', `%${q}%`)
          .orWhere('description', 'ilike', `%${q}%`)
          .orWhere('address', 'ilike', `%${q}%`);
      });
    }

    // Category filter
    if (category) {
      dbQuery = dbQuery.where('category', category);
    }

    // Status filter
    if (status) {
      dbQuery = dbQuery.where('status', status);
    }

    // Priority filter
    if (priority) {
      dbQuery = dbQuery.where('priority', priority);
    }

    // Date range filter
    if (dateFrom) {
      dbQuery = dbQuery.where('created_at', '>=', new Date(dateFrom));
    }
    if (dateTo) {
      dbQuery = dbQuery.where('created_at', '<=', new Date(dateTo));
    }

    // Location filter (within radius)
    if (location) {
      dbQuery = dbQuery.whereRaw(
        `ST_DWithin(location, ST_Point(?, ?)::geography, ?)`,
        [location.longitude, location.latitude, location.radius * 1000] // Convert km to meters
      );
    }

    // Get total count
    const totalQuery = dbQuery.clone().count('* as count').first();
    const totalResult = await totalQuery;
    const total = parseInt(totalResult?.count as string) || 0;

    // Apply pagination and sorting
    const issues = await dbQuery
      .orderBy(sortBy, sortOrder)
      .limit(limit)
      .offset(offset);

    return {
      success: true,
      data: issues.map(this.mapIssue),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Update issue status
   */
  static async updateIssueStatus(
    issueId: string,
    status: IssueStatus,
    actorId: string,
    comment?: string
  ): Promise<Issue> {
    const issue = await db('issues').where('id', issueId).first();
    if (!issue) {
      throw new Error('Issue not found');
    }

    const oldStatus = issue.status;
    const updateData: any = {
      status,
      updated_at: new Date(),
    };

    // Set resolution date if status is resolved
    if (status === IssueStatus.RESOLVED) {
      updateData.resolved_at = new Date();
      updateData.actual_resolution_date = new Date();
    }

    // Set closed date if status is closed
    if (status === IssueStatus.CLOSED) {
      updateData.closed_at = new Date();
    }

    const [updatedIssue] = await db('issues')
      .where('id', issueId)
      .update(updateData)
      .returning('*');

    // Create timeline event
    await this.createTimelineEvent({
      issueId,
      type: TimelineEventType.STATUS_CHANGED,
      title: `Status changed from ${oldStatus} to ${status}`,
      description: comment || `Issue status updated to ${status}`,
      actorId,
      actorType: 'user',
      isPublic: true,
      metadata: {
        oldStatus,
        newStatus: status,
      },
    });

    return this.mapIssue(updatedIssue);
  }

  /**
   * Assign issue to user
   */
  static async assignIssue(
    issueId: string,
    assigneeId: string,
    actorId: string
  ): Promise<Issue> {
    const [updatedIssue] = await db('issues')
      .where('id', issueId)
      .update({
        assigned_to: assigneeId,
        updated_at: new Date(),
      })
      .returning('*');

    // Create timeline event
    await this.createTimelineEvent({
      issueId,
      type: TimelineEventType.ASSIGNED,
      title: 'Issue Assigned',
      description: `Issue assigned to user ${assigneeId}`,
      actorId,
      actorType: 'user',
      isPublic: true,
      metadata: {
        assigneeId,
      },
    });

    return this.mapIssue(updatedIssue);
  }

  /**
   * Add comment to issue
   */
  static async addComment(
    issueId: string,
    comment: string,
    actorId: string,
    isPublic: boolean = true
  ): Promise<void> {
    // Create timeline event
    await this.createTimelineEvent({
      issueId,
      type: TimelineEventType.COMMENT_ADDED,
      title: 'Comment Added',
      description: comment,
      actorId,
      actorType: 'user',
      isPublic,
    });
  }

  /**
   * Reopen an issue
   */
  static async reopenIssue(issueId: string, actorId: string, comment?: string): Promise<Issue> {
    const [updated] = await db('issues')
      .where('id', issueId)
      .update({
        status: IssueStatus.REOPENED,
        closed_at: null,
        updated_at: new Date(),
      })
      .returning('*');

    await this.createTimelineEvent({
      issueId,
      type: TimelineEventType.REOPENED,
      title: 'Issue Reopened',
      description: comment || 'Issue reopened by user',
      actorId,
      actorType: 'user',
      isPublic: true,
    });

    return this.mapIssue(updated);
  }

  /**
   * Verify an issue (moderation)
   */
  static async verifyIssue(issueId: string, actorId: string, comment?: string): Promise<Issue> {
    const [updated] = await db('issues')
      .where('id', issueId)
      .update({
        status: IssueStatus.VERIFIED,
        verified_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');

    await this.createTimelineEvent({
      issueId,
      type: TimelineEventType.VERIFIED,
      title: 'Issue Verified',
      description: comment || 'Issue verified by moderator',
      actorId,
      actorType: 'admin',
      isPublic: true,
    });

    return this.mapIssue(updated);
  }

  /**
   * Add community vote
   */
  static async addCommunityVote(params: {
    issueId: string;
    voterId: string;
    voterType: 'citizen' | 'ngo' | 'rwa' | 'verifier';
    voteType: 'severity' | 'legitimacy' | 'priority';
    value: number;
    comment?: string;
  }): Promise<void> {
    await db('community_votes').insert({
      id: uuidv4(),
      issue_id: params.issueId,
      voter_id: params.voterId,
      voter_type: params.voterType,
      vote_type: params.voteType,
      value: params.value,
      comment: params.comment,
      created_at: new Date(),
    });

    await this.createTimelineEvent({
      issueId: params.issueId,
      type: TimelineEventType.VOTE_ADDED,
      title: 'Community Vote Added',
      description: `${params.voteType}=${params.value}`,
      actorId: params.voterId,
      actorType: 'user',
      isPublic: true,
    });
  }

  /**
   * Attach proof-of-fix image (redacted) and store hash
   */
  static async attachProofOfFix(params: {
    issueId: string;
    actorId: string;
    filePath: string;
    originalName: string;
    mimeType: string;
    makePublic?: boolean;
  }): Promise<void> {
    const processed = await ComputerVisionService.processImageForRedaction(params.filePath, {
      redactFaces: true,
      redactPlates: true,
      generateThumbnail: true,
    });

    await db('attachments').insert({
      id: uuidv4(),
      issue_id: params.issueId,
      filename: path.basename(processed.redactedPath),
      original_name: params.originalName,
      mime_type: params.mimeType,
      size: (await fs.stat(processed.redactedPath)).size,
      url: `/uploads/redacted/${path.basename(processed.redactedPath)}`,
      thumbnail_url: processed.thumbnailPath ? `/uploads/thumbnails/${path.basename(processed.thumbnailPath)}` : null,
      is_redacted: true,
      redacted_url: `/uploads/redacted/${path.basename(processed.redactedPath)}`,
      hash: processed.hash,
      uploaded_at: new Date(),
      metadata: JSON.stringify(processed.redactionData),
      is_public: params.makePublic ?? true,
    });

    await this.createTimelineEvent({
      issueId: params.issueId,
      type: TimelineEventType.ATTACHMENT_ADDED,
      title: 'Proof of Fix Uploaded',
      description: 'Redacted proof-of-fix added',
      actorId: params.actorId,
      actorType: 'admin',
      isPublic: true,
    });

    await ComputerVisionService.cleanupTempFiles([params.filePath]);
  }

  /**
   * Get issue timeline
   */
  static async getIssueTimeline(issueId: string): Promise<TimelineEvent[]> {
    const events = await db('timeline_events')
      .where('issue_id', issueId)
      .where('is_public', true)
      .orderBy('created_at', 'desc');

    return events.map(this.mapTimelineEvent);
  }

  /**
   * Mark issue as duplicate
   */
  static async markAsDuplicate(
    issueId: string,
    duplicateOfId: string,
    actorId: string
  ): Promise<Issue> {
    const [updatedIssue] = await db('issues')
      .where('id', issueId)
      .update({
        status: IssueStatus.DUPLICATE,
        duplicate_of: duplicateOfId,
        updated_at: new Date(),
      })
      .returning('*');

    // Create timeline event
    await this.createTimelineEvent({
      issueId,
      type: TimelineEventType.DUPLICATE_MARKED,
      title: 'Marked as Duplicate',
      description: `Issue marked as duplicate of ${duplicateOfId}`,
      actorId,
      actorType: 'user',
      isPublic: true,
      metadata: {
        duplicateOfId,
      },
    });

    return this.mapIssue(updatedIssue);
  }

  /**
   * Merge issues
   */
  static async mergeIssues(
    sourceIssueId: string,
    targetIssueId: string,
    actorId: string
  ): Promise<Issue> {
    // Update source issue
    await db('issues')
      .where('id', sourceIssueId)
      .update({
        status: IssueStatus.MERGED,
        merged_into: targetIssueId,
        updated_at: new Date(),
      });

    // Create timeline events
    await this.createTimelineEvent({
      issueId: sourceIssueId,
      type: TimelineEventType.MERGED,
      title: 'Issue Merged',
      description: `Issue merged into ${targetIssueId}`,
      actorId,
      actorType: 'user',
      isPublic: true,
      metadata: {
        mergedIntoId: targetIssueId,
      },
    });

    await this.createTimelineEvent({
      issueId: targetIssueId,
      type: TimelineEventType.MERGED,
      title: 'Issue Merged',
      description: `Issue ${sourceIssueId} merged into this issue`,
      actorId,
      actorType: 'user',
      isPublic: true,
      metadata: {
        mergedFromId: sourceIssueId,
      },
    });

    // Get updated target issue
    const targetIssue = await db('issues').where('id', targetIssueId).first();
    return this.mapIssue(targetIssue);
  }

  /**
   * Find duplicate issues
   */
  private static async findDuplicateIssue(
    hash: string,
    location: { latitude: number; longitude: number },
    timeWindowHours: number
  ): Promise<Issue | null> {
    const timeWindow = new Date(Date.now() - timeWindowHours * 60 * 60 * 1000);

    const duplicate = await db('issues')
      .where('hash', hash)
      .where('created_at', '>=', timeWindow)
      .whereRaw(
        `ST_DWithin(location, ST_Point(?, ?)::geography, 50)`, // Within 50 meters
        [location.longitude, location.latitude]
      )
      .first();

    return duplicate ? this.mapIssue(duplicate) : null;
  }

  /**
   * Generate issue hash for deduplication
   */
  private static generateIssueHash(data: {
    title: string;
    description: string;
    category: IssueCategory;
    location: { latitude: number; longitude: number };
    reporterId: string;
  }): string {
    const hashData = {
      title: data.title.toLowerCase().trim(),
      description: data.description.toLowerCase().trim(),
      category: data.category,
      location: {
        lat: Math.round(data.location.latitude * 1000) / 1000, // Round to 3 decimal places
        lng: Math.round(data.location.longitude * 1000) / 1000,
      },
      reporterId: data.reporterId,
    };

    return crypto.createHash('sha256').update(JSON.stringify(hashData)).digest('hex');
  }

  /**
   * Create timeline event
   */
  private static async createTimelineEvent(eventData: {
    issueId: string;
    type: TimelineEventType;
    title: string;
    description: string;
    actorId: string;
    actorType: 'user' | 'system' | 'admin';
    isPublic: boolean;
    metadata?: any;
  }): Promise<void> {
    await db('timeline_events').insert({
      id: uuidv4(),
      issue_id: eventData.issueId,
      type: eventData.type,
      title: eventData.title,
      description: eventData.description,
      actor_id: eventData.actorId,
      actor_type: eventData.actorType,
      is_public: eventData.isPublic,
      metadata: JSON.stringify(eventData.metadata || {}),
      created_at: new Date(),
    });
  }

  /**
   * Map database record to Issue type
   */
  private static mapIssue(dbRecord: any): Issue {
    return {
      id: dbRecord.id,
      title: dbRecord.title,
      description: dbRecord.description,
      category: dbRecord.category,
      subcategory: dbRecord.subcategory,
      priority: dbRecord.priority,
      status: dbRecord.status,
      location: {
        latitude: parseFloat(dbRecord.location.split(' ')[1]),
        longitude: parseFloat(dbRecord.location.split(' ')[0]),
        address: dbRecord.address,
        ward: dbRecord.ward,
        zone: dbRecord.zone,
      },
      reporterId: dbRecord.reporter_id,
      assignedTo: dbRecord.assigned_to,
      department: dbRecord.department,
      isPublic: dbRecord.is_public,
      isAnonymous: dbRecord.is_anonymous,
      consentForPublicUse: dbRecord.consent_for_public_use,
      estimatedResolutionDate: dbRecord.estimated_resolution_date,
      actualResolutionDate: dbRecord.actual_resolution_date,
      createdAt: dbRecord.created_at,
      updatedAt: dbRecord.updated_at,
      reportedAt: dbRecord.reported_at,
      verifiedAt: dbRecord.verified_at,
      escalatedAt: dbRecord.escalated_at,
      resolvedAt: dbRecord.resolved_at,
      closedAt: dbRecord.closed_at,
      tags: JSON.parse(dbRecord.tags || '[]'),
      attachments: [], // Will be populated separately
      timeline: [], // Will be populated separately
      communityVotes: [], // Will be populated separately
      slaBreachCount: dbRecord.sla_breach_count,
      escalationLevel: dbRecord.escalation_level,
      hash: dbRecord.hash,
      duplicateOf: dbRecord.duplicate_of,
      mergedInto: dbRecord.merged_into,
    };
  }

  /**
   * Map database record to TimelineEvent type
   */
  private static mapTimelineEvent(dbRecord: any): TimelineEvent {
    return {
      id: dbRecord.id,
      issueId: dbRecord.issue_id,
      type: dbRecord.type,
      title: dbRecord.title,
      description: dbRecord.description,
      actorId: dbRecord.actor_id,
      actorType: dbRecord.actor_type,
      metadata: JSON.parse(dbRecord.metadata || '{}'),
      createdAt: dbRecord.created_at,
      isPublic: dbRecord.is_public,
    };
  }
}
