import { Request, Response } from 'express';
import { db } from '@/config/database';

export class MapController {
  static async clusters(req: Request, res: Response): Promise<void> {
    const { zoom = 12, north, south, east, west } = req.query as any;

    // Define precision by zoom
    const z = Math.max(1, Math.min(20, parseInt(zoom)));
    const precision = z >= 16 ? 5 : z >= 13 ? 4 : z >= 10 ? 3 : 2;
    const clusterSizeMeters = Math.max(25, 4000 / z);

    // Filter to bounds if provided
    let where = db('issues').where('is_public', true).andWhereNotNull('location');
    if (north && south && east && west) {
      where = where.whereRaw(
        'ST_Intersects(location, ST_MakeEnvelope(?, ?, ?, ?, 4326))',
        [parseFloat(west), parseFloat(south), parseFloat(east), parseFloat(north)]
      );
    }

    // Grid-based clustering via rounding coordinates to grid
    const rows = await where
      .select(
        db.raw(`ROUND(CAST(ST_X(location) AS numeric), ${precision}) as lng_grid`),
        db.raw(`ROUND(CAST(ST_Y(location) AS numeric), ${precision}) as lat_grid`),
        db.raw('COUNT(*) as count')
      )
      .groupByRaw('1,2')
      .orderBy('count', 'desc')
      .limit(1000);

    const features = rows.map((r: any) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [parseFloat(r.lng_grid), parseFloat(r.lat_grid)] },
      properties: { count: parseInt(r.count) },
    }));

    res.json({ type: 'FeatureCollection', features, clusterSizeMeters });
  }

  static async heatmap(req: Request, res: Response): Promise<void> {
    const { north, south, east, west, bucket = 0.01 } = req.query as any;
    let where = db('issues').where('is_public', true).andWhereNotNull('location');
    if (north && south && east && west) {
      where = where.whereRaw(
        'ST_Intersects(location, ST_MakeEnvelope(?, ?, ?, ?, 4326))',
        [parseFloat(west), parseFloat(south), parseFloat(east), parseFloat(north)]
      );
    }

    const b = Math.max(0.001, parseFloat(bucket));
    const rows = await where
      .select(
        db.raw(`ROUND(CAST(ST_X(location) AS numeric)/${b})*${b} as lng_bin`),
        db.raw(`ROUND(CAST(ST_Y(location) AS numeric)/${b})*${b} as lat_bin`),
        db.raw('COUNT(*) as intensity')
      )
      .groupByRaw('1,2')
      .orderBy('intensity', 'desc')
      .limit(5000);

    const features = rows.map((r: any) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [parseFloat(r.lng_bin), parseFloat(r.lat_bin)] },
      properties: { intensity: parseInt(r.intensity) },
    }));

    res.json({ type: 'FeatureCollection', features, bucket: b });
  }
}


