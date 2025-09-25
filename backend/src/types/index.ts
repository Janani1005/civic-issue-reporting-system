export interface User {
  id: string;
  email: string;
  phone?: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  isVerified: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
  deviceFingerprint?: string;
  location?: {
    latitude: number;
    longitude: number;
    address?: string;
  };
}

export enum UserRole {
  CITIZEN = 'citizen',
  ADMIN = 'admin',
  MODERATOR = 'moderator',
  NGO = 'ngo',
  RWA = 'rwa',
  MUNICIPAL_OFFICIAL = 'municipal_official',
  VERIFIER = 'verifier',
}

export interface Issue {
  id: string;
  title: string;
  description: string;
  category: IssueCategory;
  subcategory?: string;
  priority: IssuePriority;
  status: IssueStatus;
  location: {
    latitude: number;
    longitude: number;
    address: string;
    ward?: string;
    zone?: string;
  };
  reporterId: string;
  assignedTo?: string;
  department?: string;
  isPublic: boolean;
  isAnonymous: boolean;
  consentForPublicUse: boolean;
  estimatedResolutionDate?: Date;
  actualResolutionDate?: Date;
  createdAt: Date;
  updatedAt: Date;
  reportedAt: Date;
  verifiedAt?: Date;
  escalatedAt?: Date;
  resolvedAt?: Date;
  closedAt?: Date;
  tags: string[];
  attachments: IssueAttachment[];
  timeline: TimelineEvent[];
  communityVotes: CommunityVote[];
  slaBreachCount: number;
  escalationLevel: number;
  hash: string; // For deduplication
  duplicateOf?: string;
  mergedInto?: string;
}

export enum IssueCategory {
  INFRASTRUCTURE = 'infrastructure',
  SANITATION = 'sanitation',
  WATER = 'water',
  ELECTRICITY = 'electricity',
  ROADS = 'roads',
  TRANSPORT = 'transport',
  HEALTH = 'health',
  EDUCATION = 'education',
  SAFETY = 'safety',
  ENVIRONMENT = 'environment',
  OTHER = 'other',
}

export enum IssuePriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  URGENT = 'urgent',
  CRITICAL = 'critical',
}

export enum IssueStatus {
  REPORTED = 'reported',
  VERIFIED = 'verified',
  IN_PROGRESS = 'in_progress',
  RESOLVED = 'resolved',
  CLOSED = 'closed',
  REOPENED = 'reopened',
  ESCALATED = 'escalated',
  DUPLICATE = 'duplicate',
  INVALID = 'invalid',
}

export interface IssueAttachment {
  id: string;
  issueId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
  thumbnailUrl?: string;
  isRedacted: boolean;
  redactedUrl?: string;
  hash: string;
  uploadedAt: Date;
  metadata?: {
    width?: number;
    height?: number;
    duration?: number;
    exif?: any;
  };
}

export interface TimelineEvent {
  id: string;
  issueId: string;
  type: TimelineEventType;
  title: string;
  description: string;
  actorId: string;
  actorType: 'user' | 'system' | 'admin';
  metadata?: any;
  createdAt: Date;
  isPublic: boolean;
}

export enum TimelineEventType {
  CREATED = 'created',
  UPDATED = 'updated',
  STATUS_CHANGED = 'status_changed',
  ASSIGNED = 'assigned',
  VERIFIED = 'verified',
  ESCALATED = 'escalated',
  RESOLVED = 'resolved',
  CLOSED = 'closed',
  REOPENED = 'reopened',
  COMMENT_ADDED = 'comment_added',
  ATTACHMENT_ADDED = 'attachment_added',
  VOTE_ADDED = 'vote_added',
  SLA_BREACH = 'sla_breach',
  DUPLICATE_MARKED = 'duplicate_marked',
  MERGED = 'merged',
}

export interface CommunityVote {
  id: string;
  issueId: string;
  voterId: string;
  voterType: 'citizen' | 'ngo' | 'rwa' | 'verifier';
  voteType: 'severity' | 'legitimacy' | 'priority';
  value: number; // 1-5 scale
  comment?: string;
  createdAt: Date;
}

export interface SLA {
  id: string;
  category: IssueCategory;
  priority: IssuePriority;
  department: string;
  resolutionTimeHours: number;
  escalationTimeHours: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EscalationRule {
  id: string;
  name: string;
  conditions: EscalationCondition[];
  actions: EscalationAction[];
  isActive: boolean;
  priority: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface EscalationCondition {
  field: string;
  operator: 'equals' | 'greater_than' | 'less_than' | 'contains' | 'in';
  value: any;
}

export interface EscalationAction {
  type: 'notify' | 'assign' | 'escalate' | 'change_priority' | 'change_status';
  target: string;
  value?: any;
}

export interface DeviceFingerprint {
  id: string;
  userId?: string;
  fingerprint: string;
  userAgent: string;
  screenResolution: string;
  timezone: string;
  language: string;
  platform: string;
  cookieEnabled: boolean;
  doNotTrack: boolean;
  plugins: string[];
  fonts: string[];
  canvas: string;
  webgl: string;
  audio: string;
  ipAddress: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  createdAt: Date;
  lastSeenAt: Date;
  isBlocked: boolean;
  riskScore: number;
}

export interface AuditLog {
  id: string;
  userId?: string;
  action: string;
  resource: string;
  resourceId: string;
  oldValues?: any;
  newValues?: any;
  ipAddress: string;
  userAgent: string;
  createdAt: Date;
}

export interface GeospatialQuery {
  bounds?: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  center?: {
    latitude: number;
    longitude: number;
  };
  radius?: number;
  zoom?: number;
  categories?: IssueCategory[];
  statuses?: IssueStatus[];
  priorities?: IssuePriority[];
  dateRange?: {
    start: Date;
    end: Date;
  };
}

export interface MapCluster {
  id: string;
  center: {
    latitude: number;
    longitude: number;
  };
  count: number;
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  issues: string[];
  category: IssueCategory;
  priority: IssuePriority;
}

export interface KPI {
  id: string;
  name: string;
  value: number;
  unit: string;
  period: 'daily' | 'weekly' | 'monthly' | 'yearly';
  date: Date;
  metadata?: any;
}

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: any;
  isRead: boolean;
  createdAt: Date;
  readAt?: Date;
}

export enum NotificationType {
  ISSUE_CREATED = 'issue_created',
  ISSUE_UPDATED = 'issue_updated',
  ISSUE_RESOLVED = 'issue_resolved',
  ISSUE_ESCALATED = 'issue_escalated',
  COMMENT_ADDED = 'comment_added',
  VOTE_ADDED = 'vote_added',
  SLA_BREACH = 'sla_breach',
  VERIFICATION_REQUEST = 'verification_request',
  ASSIGNMENT = 'assignment',
  SYSTEM_ALERT = 'system_alert',
}

export interface Open311Service {
  service_code: string;
  service_name: string;
  description: string;
  metadata: boolean;
  type: string;
  keywords: string[];
  group: string;
}

export interface Open311Request {
  service_request_id: string;
  status: string;
  status_notes?: string;
  service_name: string;
  service_code: string;
  description: string;
  agency_responsible?: string;
  service_notice?: string;
  requested_datetime: string;
  updated_datetime: string;
  expected_datetime?: string;
  address: string;
  address_id?: string;
  zipcode?: string;
  latitude?: number;
  longitude?: number;
  media_url?: string;
}

export interface APIResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface SearchQuery extends PaginationQuery {
  q?: string;
  category?: IssueCategory;
  status?: IssueStatus;
  priority?: IssuePriority;
  dateFrom?: string;
  dateTo?: string;
  location?: {
    latitude: number;
    longitude: number;
    radius: number;
  };
}
