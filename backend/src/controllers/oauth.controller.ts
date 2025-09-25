import { Request, Response } from 'express';
import { OAuthService } from '@/services/oauth.service';

export class OAuthController {
  static async token(req: Request, res: Response): Promise<void> {
    try {
      const { grant_type } = req.body;
      if (grant_type === 'client_credentials') {
        const { client_id, client_secret, scope } = req.body;
        const token = await OAuthService.issueToken({ clientId: client_id, clientSecret: client_secret, scope });
        res.json({ success: true, data: token });
        return;
      }
      if (grant_type === 'refresh_token') {
        const { client_id, client_secret, refresh_token } = req.body;
        const token = await OAuthService.exchangeRefreshToken({ clientId: client_id, clientSecret: client_secret, refreshToken: refresh_token });
        res.json({ success: true, data: token });
        return;
      }
      res.status(400).json({ success: false, error: 'Unsupported grant_type' });
    } catch (e: any) {
      res.status(400).json({ success: false, error: e.message });
    }
  }

  static async authorize(req: Request, res: Response): Promise<void> {
    try {
      const { response_type, client_id, redirect_uri, scope, user_id } = req.query as any;
      if (response_type !== 'code') {
        res.status(400).json({ success: false, error: 'Unsupported response_type' });
        return;
      }
      const { code, expiresAt } = await OAuthService.createAuthorizationCode({
        clientId: client_id,
        redirectUri: redirect_uri,
        userId: user_id,
        scope,
      });
      res.json({ success: true, data: { code, expiresAt } });
    } catch (e: any) {
      res.status(400).json({ success: false, error: e.message });
    }
  }

  static async exchange(req: Request, res: Response): Promise<void> {
    try {
      const { client_id, client_secret, code, redirect_uri } = req.body;
      const tok = await OAuthService.exchangeAuthorizationCode({ clientId: client_id, clientSecret: client_secret, code, redirectUri: redirect_uri });
      res.json({ success: true, data: tok });
    } catch (e: any) {
      res.status(400).json({ success: false, error: e.message });
    }
  }
}


