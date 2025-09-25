import { db } from '@/config/database';
import { GeolibInputCoordinates, getDistance } from 'geolib';

export class AntiAbuseService {
  /**
   * Detect velocity anomaly between last two submissions from same user/device.
   * Flags if implied speed > 150 km/h.
   */
  static async detectVelocityAnomaly(params: {
    userId?: string;
    deviceFingerprint?: string;
    current: { latitude: number; longitude: number; timestamp?: Date };
  }): Promise<{ isAnomalous: boolean; speedKmh?: number }>
  {
    const { userId, deviceFingerprint, current } = params;
    const cutoff = new Date(Date.now() - 6 * 60 * 60 * 1000);

    let last: { lat: number; lng: number; at: Date } | null = null;

    // Prefer last issue by same user
    if (userId) {
      const rec = await db('issues')
        .select(db.raw("ST_X(location) as lng, ST_Y(location) as lat, created_at as at"))
        .where('reporter_id', userId)
        .where('created_at', '>=', cutoff)
        .orderBy('created_at', 'desc')
        .first();
      if (rec) last = { lat: parseFloat(rec.lat), lng: parseFloat(rec.lng), at: new Date(rec.at) };
    }

    // Fallback: device last_seen location
    if (!last && deviceFingerprint) {
      const dev = await db('device_fingerprints')
        .select(db.raw("ST_X(location) as lng, ST_Y(location) as lat, last_seen_at as at"))
        .where('fingerprint', deviceFingerprint)
        .first();
      if (dev && dev.lat && dev.lng) last = { lat: parseFloat(dev.lat), lng: parseFloat(dev.lng), at: new Date(dev.at) };
    }

    if (!last) return { isAnomalous: false };

    const distanceMeters = getDistance(
      { latitude: last.lat, longitude: last.lng } as GeolibInputCoordinates,
      { latitude: current.latitude, longitude: current.longitude } as GeolibInputCoordinates
    );

    const dtHours = Math.max(0.001, ((current.timestamp?.getTime() || Date.now()) - last.at.getTime()) / (1000 * 60 * 60));
    const speedKmh = (distanceMeters / 1000) / dtHours;
    return { isAnomalous: speedKmh > 150, speedKmh };
  }
}


