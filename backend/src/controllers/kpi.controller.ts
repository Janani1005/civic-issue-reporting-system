import { Request, Response } from 'express';
import { db } from '@/config/database';

export class KPIController {
  static async overview(req: Request, res: Response): Promise<void> {
    const [total, resolved, escalated, avgResolutionHours] = await Promise.all([
      db('issues').count('* as c').first(),
      db('issues').where('status', 'resolved').count('* as c').first(),
      db('issues').where('status', 'escalated').count('* as c').first(),
      db('issues')
        .whereNotNull('actual_resolution_date')
        .avg(db.raw("EXTRACT(EPOCH FROM (actual_resolution_date - reported_at))/3600 as hours"))
        .first(),
    ]);

    res.json({
      success: true,
      data: {
        total: parseInt(total?.c as string) || 0,
        resolved: parseInt(resolved?.c as string) || 0,
        escalated: parseInt(escalated?.c as string) || 0,
        avgResolutionHours: parseFloat((avgResolutionHours as any)?.hours) || 0,
      },
    });
  }

  static async verificationMetrics(req: Request, res: Response): Promise<void> {
    const byRole = await db('community_votes')
      .select('voter_type')
      .count('* as count')
      .groupBy('voter_type');
    res.json({ success: true, data: byRole });
  }

  static async timeSeries(req: Request, res: Response): Promise<void> {
    const { period = 'daily', days = 30 } = req.query as any;
    const groupExpr = period === 'weekly' ? "to_char(date_trunc('week', created_at), 'YYYY-IW')" : "to_char(created_at, 'YYYY-MM-DD')";
    const rows = await db('issues')
      .select(db.raw(`${groupExpr} as bucket`))
      .count('* as total')
      .sum({ resolved: db.raw("CASE WHEN status='resolved' THEN 1 ELSE 0 END") })
      .groupBy('bucket')
      .orderBy('bucket', 'asc')
      .limit(400);
    res.json({ success: true, data: rows });
  }

  static async segments(req: Request, res: Response): Promise<void> {
    const byCategory = await db('issues')
      .select('category')
      .count('* as count')
      .groupBy('category');
    const byWard = await db('issues')
      .select('ward')
      .count('* as count')
      .groupBy('ward');
    const byPriority = await db('issues')
      .select('priority')
      .count('* as count')
      .groupBy('priority');
    res.json({ success: true, data: { byCategory, byWard, byPriority } });
  }
}


