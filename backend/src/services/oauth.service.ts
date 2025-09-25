import { db } from '@/config/database';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

export class OAuthService {
  static async createClient(params: {
    name: string;
    redirectUris: string[];
    grants: string[];
  }): Promise<{ id: string; clientId: string; clientSecret: string }>
  {
    const clientId = crypto.randomBytes(24).toString('hex');
    const clientSecret = crypto.randomBytes(48).toString('hex');
    const [client] = await db('oauth_clients').insert({
      id: uuidv4(),
      name: params.name,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uris: JSON.stringify(params.redirectUris),
      grants: JSON.stringify(params.grants),
      is_active: true,
    }).returning('*');
    return { id: client.id, clientId, clientSecret };
  }

  static async issueToken(params: {
    clientId: string;
    clientSecret: string;
    userId?: string;
    scope?: string;
    ttlSeconds?: number;
  }): Promise<{ accessToken: string; refreshToken?: string; expiresAt: Date }>
  {
    const client = await db('oauth_clients')
      .where({ client_id: params.clientId, client_secret: params.clientSecret, is_active: true })
      .first();
    if (!client) throw new Error('Invalid client credentials');

    const accessToken = crypto.randomBytes(32).toString('hex');
    const refreshToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? 3600) * 1000);

    await db('oauth_tokens').insert({
      id: uuidv4(),
      access_token: accessToken,
      refresh_token: refreshToken,
      client_id: client.id,
      user_id: params.userId || null,
      scope: params.scope || null,
      expires_at: expiresAt,
    });

    return { accessToken, refreshToken, expiresAt };
  }

  static async validateAccessToken(token: string): Promise<{ userId?: string; clientId: string; scope?: string } | null> {
    const rec = await db('oauth_tokens')
      .where('access_token', token)
      .where('expires_at', '>', new Date())
      .first();
    if (!rec) return null;
    return { userId: rec.user_id || undefined, clientId: rec.client_id, scope: rec.scope || undefined };
  }

  static async exchangeRefreshToken(params: { clientId: string; clientSecret: string; refreshToken: string }): Promise<{ accessToken: string; refreshToken?: string; expiresAt: Date }>
  {
    const client = await db('oauth_clients')
      .where({ client_id: params.clientId, client_secret: params.clientSecret, is_active: true })
      .first();
    if (!client) throw new Error('Invalid client');

    const token = await db('oauth_tokens')
      .where({ refresh_token: params.refreshToken, client_id: client.id })
      .first();
    if (!token) throw new Error('Invalid refresh token');

    return this.issueToken({ clientId: params.clientId, clientSecret: params.clientSecret, userId: token.user_id, scope: token.scope || undefined });
  }

  static async createAuthorizationCode(params: {
    clientId: string;
    redirectUri: string;
    userId: string;
    scope?: string;
    ttlSeconds?: number;
  }): Promise<{ code: string; expiresAt: Date }>
  {
    const client = await db('oauth_clients')
      .where({ client_id: params.clientId, is_active: true })
      .first();
    if (!client) throw new Error('Invalid client');
    const code = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? 300) * 1000);
    await db('oauth_authorization_codes').insert({
      id: uuidv4(),
      code,
      client_id: client.id,
      user_id: params.userId,
      redirect_uri: params.redirectUri,
      scope: params.scope || null,
      expires_at: expiresAt,
    });
    return { code, expiresAt };
  }

  static async exchangeAuthorizationCode(params: {
    clientId: string;
    clientSecret: string;
    code: string;
    redirectUri: string;
  }): Promise<{ accessToken: string; refreshToken?: string; expiresAt: Date }>
  {
    const client = await db('oauth_clients')
      .where({ client_id: params.clientId, client_secret: params.clientSecret, is_active: true })
      .first();
    if (!client) throw new Error('Invalid client');

    const record = await db('oauth_authorization_codes')
      .where({ code: params.code, client_id: client.id, redirect_uri: params.redirectUri })
      .where('expires_at', '>', new Date())
      .first();
    if (!record) throw new Error('Invalid or expired code');

    // Consume code
    await db('oauth_authorization_codes').where('id', record.id).del();

    return this.issueToken({ clientId: params.clientId, clientSecret: params.clientSecret, userId: record.user_id, scope: record.scope || undefined });
  }
}


