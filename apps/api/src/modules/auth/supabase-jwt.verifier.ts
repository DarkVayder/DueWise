import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, JWTPayload, jwtVerify } from 'jose';
import { APP_ENV, AppEnv } from '../../config/env';
import { AuthIdentity } from './auth.types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TokenVerificationError extends Error {}

type KeyInput = Uint8Array | ReturnType<typeof createRemoteJWKSet>;

/**
 * Verifies Supabase Auth access tokens.
 *
 * - Projects using asymmetric signing keys (recommended) are verified with the project's
 *   JWKS endpoint: `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`.
 * - Projects still on the legacy shared secret set `SUPABASE_JWT_SECRET` (HS256).
 *
 * Signature, issuer, audience, expiry and `role` are all enforced.
 */
@Injectable()
export class SupabaseJwtVerifier {
  private readonly key: KeyInput;
  private readonly algorithms: string[];
  private readonly issuer: string;
  private readonly audience: string;

  constructor(@Inject(APP_ENV) env: AppEnv) {
    this.issuer = `${env.SUPABASE_URL}/auth/v1`;
    this.audience = env.SUPABASE_JWT_AUDIENCE;
    if (env.SUPABASE_JWT_SECRET) {
      this.key = new TextEncoder().encode(env.SUPABASE_JWT_SECRET);
      this.algorithms = ['HS256'];
    } else {
      this.key = createRemoteJWKSet(new URL(`${this.issuer}/.well-known/jwks.json`), {
        cooldownDuration: 30_000,
        cacheMaxAge: 10 * 60_000,
      });
      this.algorithms = ['ES256', 'RS256', 'EdDSA'];
    }
  }

  async verify(token: string): Promise<AuthIdentity> {
    let payload: JWTPayload;
    try {
      const result = await jwtVerify(token, this.key as Uint8Array, {
        issuer: this.issuer,
        audience: this.audience,
        algorithms: this.algorithms,
        requiredClaims: ['sub', 'exp'],
        clockTolerance: 5,
      });
      payload = result.payload;
    } catch {
      throw new TokenVerificationError('Invalid or expired access token');
    }

    const sub = payload.sub;
    if (!sub || !UUID_RE.test(sub)) {
      throw new TokenVerificationError('Token subject is not a valid user id');
    }
    if (payload['role'] !== 'authenticated') {
      throw new TokenVerificationError('Token does not belong to an authenticated user');
    }
    const email = typeof payload['email'] === 'string' ? payload['email'].toLowerCase() : '';
    if (!email) {
      throw new TokenVerificationError('Token has no email claim');
    }

    const meta = (payload['user_metadata'] ?? {}) as Record<string, unknown>;
    const str = (v: unknown, max: number) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
    const avatar = str(meta['avatar_url'], 2048);

    return {
      userId: sub.toLowerCase(),
      email,
      displayName: str(meta['full_name'], 120) ?? str(meta['name'], 120),
      avatarUrl: avatar && /^https:\/\//i.test(avatar) ? avatar : null,
    };
  }
}
