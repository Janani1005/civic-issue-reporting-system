import { Request, Response } from 'express';
import { db } from '@/config/database';

export class ExportController {
  static async exportCSV(req: Request, res: Response): Promise<void> {
    const rows = await db('issues')
      .select(
        'id', 'title', 'description', 'category', 'priority', 'status',
        'address', 'ward', 'zone', 'created_at', 'updated_at', 'reported_at',
        db.raw('ST_X(location) as longitude'),
        db.raw('ST_Y(location) as latitude')
      )
      .where('is_public', true)
      .orderBy('created_at', 'desc');

    const header = Object.keys(rows[0] || {});
    const csv = [header.join(',')]
      .concat(rows.map(r => header.map(h => JSON.stringify(r[h] ?? '')).join(',')))
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="issues.csv"');
    res.send(csv);
  }

  static async exportGeoJSON(req: Request, res: Response): Promise<void> {
    const rows = await db('issues')
      .select(
        'id', 'title', 'description', 'category', 'priority', 'status',
        'address', 'ward', 'zone', 'created_at', 'updated_at', 'reported_at',
        db.raw('ST_AsGeoJSON(location)::json as geometry')
      )
      .where('is_public', true)
      .orderBy('created_at', 'desc');

    const featureCollection = {
      type: 'FeatureCollection',
      features: rows.map((r: any) => ({
        type: 'Feature',
        geometry: r.geometry,
        properties: {
          id: r.id,
          title: r.title,
          description: r.description,
          category: r.category,
          priority: r.priority,
          status: r.status,
          address: r.address,
          ward: r.ward,
          zone: r.zone,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          reportedAt: r.reported_at,
        },
      }))
    };

    res.setHeader('Content-Type', 'application/geo+json');
    res.send(featureCollection);
  }
}


