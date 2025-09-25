import { Request, Response } from 'express';
import axios from 'axios';
import { config } from '@/config';
import { db } from '@/config/database';

export class Open311Controller {
  static async listServices(req: Request, res: Response): Promise<void> {
    try {
      const { data } = await axios.get(`${config.external.open311BaseUrl}/services.json`);
      // Transform to Open311 services schema passthrough (already compliant), ensure keys present
      const services = (data || []).map((s: any) => ({
        service_code: String(s.service_code || s.code || ''),
        service_name: s.service_name || s.name || '',
        description: s.description || '',
        metadata: Boolean(s.metadata ?? true),
        type: s.type || 'realtime',
        keywords: s.keywords || [],
        group: s.group || '',
      }));
      res.json({ success: true, data: services });
    } catch (e: any) {
      res.status(500).json({ success: false, error: 'Failed to fetch Open311 services' });
    }
  }

  static async postRequest(req: Request, res: Response): Promise<void> {
    try {
      const { service_code, description, address_string, lat, long } = req.body;
      // Transform to Open311-compliant request format
      const payload: any = {
        service_code: String(service_code),
        description: String(description || ''),
        address_string: String(address_string || ''),
        lat: lat !== undefined ? Number(lat) : undefined,
        long: long !== undefined ? Number(long) : undefined,
      };
      const { data } = await axios.post(`${config.external.open311BaseUrl}/requests.json`, payload);
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(400).json({ success: false, error: 'Failed to submit Open311 request' });
    }
  }

  static async listRequests(req: Request, res: Response): Promise<void> {
    try {
      const { data } = await axios.get(`${config.external.open311BaseUrl}/requests.json`);
      const requests = (data || []).map((r: any) => ({
        service_request_id: String(r.service_request_id || r.id || ''),
        status: r.status || 'open',
        status_notes: r.status_notes || '',
        service_name: r.service_name || '',
        service_code: String(r.service_code || ''),
        description: r.description || '',
        requested_datetime: r.requested_datetime || r.created_at || '',
        updated_datetime: r.updated_datetime || r.updated_at || '',
        expected_datetime: r.expected_datetime || undefined,
        address: r.address || '',
        latitude: r.lat || r.latitude,
        longitude: r.long || r.longitude,
        media_url: r.media_url || undefined,
      }));
      res.json({ success: true, data: requests });
    } catch (e: any) {
      res.status(500).json({ success: false, error: 'Failed to fetch Open311 requests' });
    }
  }

  static async exportPublicCSV(req: Request, res: Response): Promise<void> {
    try {
      const rows = await db('issues')
        .select('id', 'title', 'description', 'category', 'status', 'address', 'created_at')
        .where('is_public', true)
        .orderBy('created_at', 'desc');
      const header = Object.keys(rows[0] || {});
      const csv = [header.join(',')]
        .concat(rows.map(r => header.map(h => JSON.stringify(r[h] ?? '')).join(',')))
        .join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="open311_public.csv"');
      res.send(csv);
    } catch (e: any) {
      res.status(500).json({ success: false, error: 'Failed to export data' });
    }
  }
}


