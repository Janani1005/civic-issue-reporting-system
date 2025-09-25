import { db } from '@/config/database';
import { DeviceFingerprint } from '@/types';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

export class DeviceFingerprintService {
  /**
   * Create or update device fingerprint
   */
  static async createOrUpdate(fingerprintData: {
    userId?: string;
    fingerprint: string;
    userAgent: string;
    screenResolution?: string;
    timezone?: string;
    language?: string;
    platform?: string;
    cookieEnabled?: boolean;
    doNotTrack?: boolean;
    plugins?: string[];
    fonts?: string[];
    canvas?: string;
    webgl?: string;
    audio?: string;
    ipAddress: string;
    location?: { latitude: number; longitude: number };
  }): Promise<DeviceFingerprint> {
    const {
      userId,
      fingerprint,
      userAgent,
      screenResolution,
      timezone,
      language,
      platform,
      cookieEnabled = true,
      doNotTrack = false,
      plugins = [],
      fonts = [],
      canvas,
      webgl,
      audio,
      ipAddress,
      location,
    } = fingerprintData;

    // Check if fingerprint already exists
    const existing = await db('device_fingerprints')
      .where('fingerprint', fingerprint)
      .first();

    if (existing) {
      // Update existing fingerprint
      const [updated] = await db('device_fingerprints')
        .where('id', existing.id)
        .update({
          user_id: userId || existing.user_id,
          last_seen_at: new Date(),
          submission_count: existing.submission_count + 1,
          ip_address: ipAddress,
          location: location ? `POINT(${location.longitude} ${location.latitude})` : existing.location,
          risk_score: this.calculateRiskScore({
            ...existing,
            ...fingerprintData,
            submission_count: existing.submission_count + 1,
          }),
        })
        .returning('*');

      return this.mapDeviceFingerprint(updated);
    } else {
      // Create new fingerprint
      const [newFingerprint] = await db('device_fingerprints')
        .insert({
          id: uuidv4(),
          user_id: userId,
          fingerprint,
          user_agent: userAgent,
          screen_resolution: screenResolution,
          timezone,
          language,
          platform,
          cookie_enabled: cookieEnabled,
          do_not_track: doNotTrack,
          plugins: JSON.stringify(plugins),
          fonts: JSON.stringify(fonts),
          canvas_fingerprint: canvas,
          webgl_fingerprint: webgl,
          audio_fingerprint: audio,
          ip_address: ipAddress,
          location: location ? `POINT(${location.longitude} ${location.latitude})` : null,
          risk_score: this.calculateRiskScore(fingerprintData),
          submission_count: 1,
          first_seen_at: new Date(),
          last_seen_at: new Date(),
        })
        .returning('*');

      return this.mapDeviceFingerprint(newFingerprint);
    }
  }

  /**
   * Get device fingerprint by ID
   */
  static async getById(id: string): Promise<DeviceFingerprint | null> {
    const fingerprint = await db('device_fingerprints').where('id', id).first();
    return fingerprint ? this.mapDeviceFingerprint(fingerprint) : null;
  }

  /**
   * Get device fingerprint by fingerprint string
   */
  static async getByFingerprint(fingerprint: string): Promise<DeviceFingerprint | null> {
    const device = await db('device_fingerprints')
      .where('fingerprint', fingerprint)
      .first();
    return device ? this.mapDeviceFingerprint(device) : null;
  }

  /**
   * Get fingerprints by user ID
   */
  static async getByUserId(userId: string): Promise<DeviceFingerprint[]> {
    const fingerprints = await db('device_fingerprints')
      .where('user_id', userId)
      .orderBy('last_seen_at', 'desc');
    
    return fingerprints.map(this.mapDeviceFingerprint);
  }

  /**
   * Block device fingerprint
   */
  static async blockFingerprint(id: string, reason?: string): Promise<void> {
    await db('device_fingerprints')
      .where('id', id)
      .update({
        is_blocked: true,
        metadata: db.raw('metadata || ?', [JSON.stringify({ blocked_reason: reason, blocked_at: new Date() })]),
        updated_at: new Date(),
      });
  }

  /**
   * Unblock device fingerprint
   */
  static async unblockFingerprint(id: string): Promise<void> {
    await db('device_fingerprints')
      .where('id', id)
      .update({
        is_blocked: false,
        metadata: db.raw('metadata || ?', [JSON.stringify({ unblocked_at: new Date() })]),
        updated_at: new Date(),
      });
  }

  /**
   * Get high-risk fingerprints
   */
  static async getHighRiskFingerprints(threshold: number = 0.7): Promise<DeviceFingerprint[]> {
    const fingerprints = await db('device_fingerprints')
      .where('risk_score', '>=', threshold)
      .orderBy('risk_score', 'desc');

    return fingerprints.map(this.mapDeviceFingerprint);
  }

  /**
   * Get suspicious activity patterns
   */
  static async getSuspiciousActivity(limit: number = 100): Promise<DeviceFingerprint[]> {
    const fingerprints = await db('device_fingerprints')
      .where('submission_count', '>', 10) // More than 10 submissions
      .orWhere('risk_score', '>=', 0.8) // High risk score
      .orWhere('is_blocked', true) // Blocked devices
      .orderBy('risk_score', 'desc')
      .limit(limit);

    return fingerprints.map(this.mapDeviceFingerprint);
  }

  /**
   * Check for duplicate submissions from same device
   */
  static async checkDuplicateSubmissions(
    fingerprint: string,
    timeWindow: number = 24 * 60 * 60 * 1000 // 24 hours
  ): Promise<number> {
    const since = new Date(Date.now() - timeWindow);
    
    const count = await db('device_fingerprints')
      .where('fingerprint', fingerprint)
      .where('last_seen_at', '>=', since)
      .count('* as count')
      .first();

    return parseInt(count?.count as string) || 0;
  }

  /**
   * Calculate risk score for device fingerprint
   */
  private static calculateRiskScore(data: any): number {
    let riskScore = 0;

    // High submission count increases risk
    if (data.submission_count > 50) riskScore += 0.3;
    else if (data.submission_count > 20) riskScore += 0.2;
    else if (data.submission_count > 10) riskScore += 0.1;

    // Suspicious user agent patterns
    if (data.userAgent?.includes('bot') || data.userAgent?.includes('crawler')) {
      riskScore += 0.4;
    }

    // Missing or suspicious browser features
    if (!data.cookieEnabled) riskScore += 0.1;
    if (data.doNotTrack) riskScore += 0.1;
    if (!data.canvas) riskScore += 0.2;
    if (!data.webgl) riskScore += 0.1;

    // Unusual plugin combinations
    if (data.plugins?.length === 0) riskScore += 0.2;
    if (data.plugins?.length > 20) riskScore += 0.1;

    // Suspicious screen resolution
    if (data.screenResolution === '0x0' || !data.screenResolution) {
      riskScore += 0.3;
    }

    // Multiple IP addresses (if we track this)
    // This would require additional tracking in the database

    // Time-based patterns (submissions at unusual hours)
    const hour = new Date().getHours();
    if (hour < 6 || hour > 22) riskScore += 0.1;

    return Math.min(riskScore, 1.0); // Cap at 1.0
  }

  /**
   * Generate device fingerprint from request data
   */
  static generateFingerprint(requestData: {
    userAgent: string;
    screenResolution?: string;
    timezone?: string;
    language?: string;
    platform?: string;
    cookieEnabled?: boolean;
    doNotTrack?: boolean;
    plugins?: string[];
    fonts?: string[];
    canvas?: string;
    webgl?: string;
    audio?: string;
  }): string {
    const fingerprintData = {
      userAgent: requestData.userAgent,
      screenResolution: requestData.screenResolution || '',
      timezone: requestData.timezone || '',
      language: requestData.language || '',
      platform: requestData.platform || '',
      cookieEnabled: requestData.cookieEnabled || false,
      doNotTrack: requestData.doNotTrack || false,
      plugins: requestData.plugins || [],
      fonts: requestData.fonts || [],
      canvas: requestData.canvas || '',
      webgl: requestData.webgl || '',
      audio: requestData.audio || '',
    };

    const fingerprintString = JSON.stringify(fingerprintData);
    return crypto.createHash('sha256').update(fingerprintString).digest('hex');
  }

  /**
   * Map database record to DeviceFingerprint type
   */
  private static mapDeviceFingerprint(dbRecord: any): DeviceFingerprint {
    return {
      id: dbRecord.id,
      userId: dbRecord.user_id,
      fingerprint: dbRecord.fingerprint,
      userAgent: dbRecord.user_agent,
      screenResolution: dbRecord.screen_resolution,
      timezone: dbRecord.timezone,
      language: dbRecord.language,
      platform: dbRecord.platform,
      cookieEnabled: dbRecord.cookie_enabled,
      doNotTrack: dbRecord.do_not_track,
      plugins: JSON.parse(dbRecord.plugins || '[]'),
      fonts: JSON.parse(dbRecord.fonts || '[]'),
      canvas: dbRecord.canvas_fingerprint,
      webgl: dbRecord.webgl_fingerprint,
      audio: dbRecord.audio_fingerprint,
      ipAddress: dbRecord.ip_address,
      location: dbRecord.location ? {
        latitude: parseFloat(dbRecord.location.split(' ')[1]),
        longitude: parseFloat(dbRecord.location.split(' ')[0]),
      } : undefined,
      createdAt: dbRecord.created_at,
      lastSeenAt: dbRecord.last_seen_at,
      isBlocked: dbRecord.is_blocked,
      riskScore: parseFloat(dbRecord.risk_score),
    };
  }
}
