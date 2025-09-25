import { db } from '@/config/database';
import { Issue, IssueCategory, IssuePriority, IssueStatus, SLA, EscalationRule, EscalationCondition, EscalationAction } from '@/types';
import { v4 as uuidv4 } from 'uuid';
import cron from 'node-cron';

export class SLAService {
  private static escalationJob: cron.ScheduledTask | null = null;

  /**
   * Initialize SLA monitoring
   */
  static initialize(): void {
    // Run SLA checks every 5 minutes
    this.escalationJob = cron.schedule('*/5 * * * *', async () => {
      await this.checkSLAViolations();
      await this.processEscalations();
    });

    console.log('SLA monitoring initialized');
  }

  /**
   * Stop SLA monitoring
   */
  static stop(): void {
    if (this.escalationJob) {
      this.escalationJob.stop();
      this.escalationJob = null;
    }
  }

  /**
   * Create SLA rule
   */
  static async createSLARule(slaData: {
    category: IssueCategory;
    priority: IssuePriority;
    department: string;
    resolutionTimeHours: number;
    escalationTimeHours: number;
    description?: string;
    escalationActions?: any[];
  }): Promise<SLA> {
    const {
      category,
      priority,
      department,
      resolutionTimeHours,
      escalationTimeHours,
      description,
      escalationActions = [],
    } = slaData;

    const [sla] = await db('sla_rules')
      .insert({
        id: uuidv4(),
        category,
        priority,
        department,
        resolution_time_hours: resolutionTimeHours,
        escalation_time_hours: escalationTimeHours,
        description,
        escalation_actions: JSON.stringify(escalationActions),
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');

    return this.mapSLA(sla);
  }

  /**
   * Get SLA rules
   */
  static async getSLARules(filters?: {
    category?: IssueCategory;
    priority?: IssuePriority;
    department?: string;
    isActive?: boolean;
  }): Promise<SLA[]> {
    let query = db('sla_rules').select('*');

    if (filters) {
      if (filters.category) query = query.where('category', filters.category);
      if (filters.priority) query = query.where('priority', filters.priority);
      if (filters.department) query = query.where('department', filters.department);
      if (filters.isActive !== undefined) query = query.where('is_active', filters.isActive);
    }

    const rules = await query.orderBy('priority_order', 'desc');
    return rules.map(this.mapSLA);
  }

  /**
   * Update SLA rule
   */
  static async updateSLARule(
    id: string,
    updateData: Partial<{
      resolutionTimeHours: number;
      escalationTimeHours: number;
      description: string;
      escalationActions: any[];
      isActive: boolean;
    }>
  ): Promise<SLA> {
    const updateFields: any = {
      updated_at: new Date(),
    };

    if (updateData.resolutionTimeHours !== undefined) {
      updateFields.resolution_time_hours = updateData.resolutionTimeHours;
    }
    if (updateData.escalationTimeHours !== undefined) {
      updateFields.escalation_time_hours = updateData.escalationTimeHours;
    }
    if (updateData.description !== undefined) {
      updateFields.description = updateData.description;
    }
    if (updateData.escalationActions !== undefined) {
      updateFields.escalation_actions = JSON.stringify(updateData.escalationActions);
    }
    if (updateData.isActive !== undefined) {
      updateFields.is_active = updateData.isActive;
    }

    const [sla] = await db('sla_rules')
      .where('id', id)
      .update(updateFields)
      .returning('*');

    return this.mapSLA(sla);
  }

  /**
   * Delete SLA rule
   */
  static async deleteSLARule(id: string): Promise<void> {
    await db('sla_rules').where('id', id).del();
  }

  /**
   * Check SLA violations for all active issues
   */
  static async checkSLAViolations(): Promise<void> {
    const activeIssues = await db('issues')
      .select('*')
      .whereIn('status', [IssueStatus.REPORTED, IssueStatus.VERIFIED, IssueStatus.IN_PROGRESS])
      .where('is_public', true);

    for (const issue of activeIssues) {
      await this.checkIssueSLA(this.mapIssue(issue));
    }
  }

  /**
   * Check SLA for a specific issue
   */
  static async checkIssueSLA(issue: Issue): Promise<void> {
    // Get applicable SLA rule
    const slaRule = await this.getApplicableSLARule(issue.category, issue.priority, issue.department);
    if (!slaRule) {
      return; // No SLA rule applicable
    }

    const now = new Date();
    const reportedAt = new Date(issue.reportedAt);
    const hoursSinceReported = (now.getTime() - reportedAt.getTime()) / (1000 * 60 * 60);

    // Check if resolution time exceeded
    if (hoursSinceReported > slaRule.resolutionTimeHours) {
      await this.handleSLAViolation(issue, 'resolution_time_exceeded', slaRule);
    }

    // Check if escalation time exceeded
    if (hoursSinceReported > slaRule.escalationTimeHours) {
      await this.handleSLAViolation(issue, 'escalation_time_exceeded', slaRule);
    }
  }

  /**
   * Handle SLA violation
   */
  private static async handleSLAViolation(
    issue: Issue,
    violationType: 'resolution_time_exceeded' | 'escalation_time_exceeded',
    slaRule: SLA
  ): Promise<void> {
    // Update issue with SLA breach
    await db('issues')
      .where('id', issue.id)
      .update({
        sla_breach_count: issue.slaBreachCount + 1,
        escalation_level: issue.escalationLevel + 1,
        escalated_at: new Date(),
        status: IssueStatus.ESCALATED,
        updated_at: new Date(),
      });

    // Create timeline event
    await this.createTimelineEvent({
      issueId: issue.id,
      type: 'sla_breach',
      title: 'SLA Violation',
      description: `SLA ${violationType.replace('_', ' ')} - Issue escalated to level ${issue.escalationLevel + 1}`,
      actorId: 'system',
      actorType: 'system',
      isPublic: true,
      metadata: {
        violationType,
        slaRuleId: slaRule.id,
        breachCount: issue.slaBreachCount + 1,
        escalationLevel: issue.escalationLevel + 1,
      },
    });

    // Trigger escalation actions
    await this.triggerEscalationActions(issue, slaRule, violationType);
  }

  /**
   * Trigger escalation actions
   */
  private static async triggerEscalationActions(
    issue: Issue,
    slaRule: SLA,
    violationType: string
  ): Promise<void> {
    const escalationActions = slaRule.escalationActions || [];

    for (const action of escalationActions) {
      await this.executeEscalationAction(issue, action, violationType);
    }
  }

  /**
   * Execute escalation action
   */
  private static async executeEscalationAction(
    issue: Issue,
    action: EscalationAction,
    violationType: string
  ): Promise<void> {
    switch (action.type) {
      case 'notify':
        await this.sendEscalationNotification(issue, action.target, violationType);
        break;
      case 'assign':
        await this.assignToDepartment(issue, action.target);
        break;
      case 'escalate':
        await this.escalateToHigherLevel(issue, action.value);
        break;
      case 'change_priority':
        await this.changeIssuePriority(issue, action.value);
        break;
      case 'change_status':
        await this.changeIssueStatus(issue, action.value);
        break;
    }
  }

  /**
   * Send escalation notification
   */
  private static async sendEscalationNotification(
    issue: Issue,
    target: string,
    violationType: string
  ): Promise<void> {
    // In a real implementation, you would send actual notifications
    console.log(`Escalation notification sent to ${target} for issue ${issue.id}: ${violationType}`);
  }

  /**
   * Assign issue to department
   */
  private static async assignToDepartment(issue: Issue, department: string): Promise<void> {
    await db('issues')
      .where('id', issue.id)
      .update({
        department,
        updated_at: new Date(),
      });
  }

  /**
   * Escalate to higher level
   */
  private static async escalateToHigherLevel(issue: Issue, level: number): Promise<void> {
    await db('issues')
      .where('id', issue.id)
      .update({
        escalation_level: level,
        updated_at: new Date(),
      });
  }

  /**
   * Change issue priority
   */
  private static async changeIssuePriority(issue: Issue, priority: IssuePriority): Promise<void> {
    await db('issues')
      .where('id', issue.id)
      .update({
        priority,
        updated_at: new Date(),
      });
  }

  /**
   * Change issue status
   */
  private static async changeIssueStatus(issue: Issue, status: IssueStatus): Promise<void> {
    await db('issues')
      .where('id', issue.id)
      .update({
        status,
        updated_at: new Date(),
      });
  }

  /**
   * Get applicable SLA rule for issue
   */
  private static async getApplicableSLARule(
    category: IssueCategory,
    priority: IssuePriority,
    department?: string
  ): Promise<SLA | null> {
    let query = db('sla_rules')
      .where('category', category)
      .where('priority', priority)
      .where('is_active', true);

    if (department) {
      query = query.where('department', department);
    }

    const rule = await query.orderBy('priority_order', 'desc').first();
    return rule ? this.mapSLA(rule) : null;
  }

  /**
   * Process escalations based on rules
   */
  static async processEscalations(): Promise<void> {
    const escalationRules = await this.getEscalationRules();
    
    for (const rule of escalationRules) {
      await this.processEscalationRule(rule);
    }
  }

  /**
   * Get escalation rules
   */
  static async getEscalationRules(): Promise<EscalationRule[]> {
    const rules = await db('escalation_rules')
      .where('is_active', true)
      .orderBy('priority', 'desc');

    return rules.map(this.mapEscalationRule);
  }

  /**
   * Process escalation rule
   */
  private static async processEscalationRule(rule: EscalationRule): Promise<void> {
    const issues = await this.getIssuesMatchingConditions(rule.conditions);
    
    for (const issue of issues) {
      await this.executeEscalationActions(issue, rule.actions);
    }
  }

  /**
   * Get issues matching escalation conditions
   */
  private static async getIssuesMatchingConditions(conditions: EscalationCondition[]): Promise<Issue[]> {
    let query = db('issues').select('*');

    for (const condition of conditions) {
      switch (condition.operator) {
        case 'equals':
          query = query.where(condition.field, condition.value);
          break;
        case 'greater_than':
          query = query.where(condition.field, '>', condition.value);
          break;
        case 'less_than':
          query = query.where(condition.field, '<', condition.value);
          break;
        case 'contains':
          query = query.where(condition.field, 'ilike', `%${condition.value}%`);
          break;
        case 'in':
          query = query.whereIn(condition.field, condition.value);
          break;
      }
    }

    const issues = await query;
    return issues.map(this.mapIssue);
  }

  /**
   * Execute escalation actions
   */
  private static async executeEscalationActions(issue: Issue, actions: EscalationAction[]): Promise<void> {
    for (const action of actions) {
      await this.executeEscalationAction(issue, action, 'rule_triggered');
    }
  }

  /**
   * Create timeline event
   */
  private static async createTimelineEvent(eventData: {
    issueId: string;
    type: string;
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
   * Map database record to SLA type
   */
  private static mapSLA(dbRecord: any): SLA {
    return {
      id: dbRecord.id,
      category: dbRecord.category,
      priority: dbRecord.priority,
      department: dbRecord.department,
      resolutionTimeHours: dbRecord.resolution_time_hours,
      escalationTimeHours: dbRecord.escalation_time_hours,
      isActive: dbRecord.is_active,
      createdAt: dbRecord.created_at,
      updatedAt: dbRecord.updated_at,
    };
  }

  /**
   * Map database record to EscalationRule type
   */
  private static mapEscalationRule(dbRecord: any): EscalationRule {
    return {
      id: dbRecord.id,
      name: dbRecord.name,
      conditions: JSON.parse(dbRecord.conditions || '[]'),
      actions: JSON.parse(dbRecord.actions || '[]'),
      isActive: dbRecord.is_active,
      priority: dbRecord.priority,
      createdAt: dbRecord.created_at,
      updatedAt: dbRecord.updated_at,
    };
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
      attachments: [],
      timeline: [],
      communityVotes: [],
      slaBreachCount: dbRecord.sla_breach_count,
      escalationLevel: dbRecord.escalation_level,
      hash: dbRecord.hash,
      duplicateOf: dbRecord.duplicate_of,
      mergedInto: dbRecord.merged_into,
    };
  }
}
