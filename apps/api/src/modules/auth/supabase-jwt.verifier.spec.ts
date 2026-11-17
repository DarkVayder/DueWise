import { SignJWT } from 'jose';
import { loadEnv } from '../../config/env';
import { SupabaseJwtVerifier, TokenVerificationError } from './supabase-jwt.verifier';

const SECRET = 'unit-test-secret-that-is-long-enough-for-hs256';
const SUPABASE_URL = 'https://project.supabase.co';
const USER_ID = '6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';

const env = loadEnv({
  DATABASE_URL: 'postgresql://unused',
  SUPABASE_URL,
  SUPABASE_JWT_SECRET: SECRET,
});

interface TokenOptions {
  secret?: string;
  issuer?: string;
  audience?: string;
  sub?: string;
  role?: string;
  email?: string | null;
  expiresIn?: string | number;
  metadata?: Record<string, unknown>;
}

async function token(o: TokenOptions = {}): Promise<string> {
  const claims: Record<string, unknown> = {
    role: o.role ?? 'authenticated',
    user_metadata: o.metadata ?? {},
  };
  if (o.email !== null) claims.email = o.email ?? 'Ada@Example.com';
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(o.sub ?? USER_ID)
    .setIssuer(o.issuer ?? `${SUPABASE_URL}/auth/v1`)
    .setAudience(o.audience ?? 'authenticated')
    .setIssuedAt()
    .setExpirationTime(o.expiresIn ?? '1h')
    .sign(new TextEncoder().encode(o.secret ?? SECRET));
}

describe('SupabaseJwtVerifier', () => {
  const verifier = new SupabaseJwtVerifier(env);

  it('accepts a valid token and normalises the identity', async () => {
    const identity = await verifier.verify(
      await token({ metadata: { full_name: '  Ada Lovelace ', avatar_url: 'https://img/a.png' } }),
    );
    expect(identity).toEqual({
      userId: USER_ID,
      email: 'ada@example.com',
      displayName: 'Ada Lovelace',
      avatarUrl: 'https://img/a.png',
    });
  });

  it('drops non-https avatar URLs', async () => {
    const identity = await verifier.verify(
      await token({ metadata: { avatar_url: 'javascript:alert(1)' } }),
    );
    expect(identity.avatarUrl).toBeNull();
  });

  it.each<[string, TokenOptions]>([
    ['wrong signature', { secret: 'another-secret-that-is-also-long-enough' }],
    ['wrong issuer', { issuer: 'https://evil.example/auth/v1' }],
    ['wrong audience', { audience: 'anon' }],
    ['expired', { expiresIn: Math.floor(Date.now() / 1000) - 60 }],
    ['non-uuid subject', { sub: 'not-a-uuid' }],
    ['anonymous role', { role: 'anon' }],
    ['missing email', { email: null }],
  ])('rejects a token with %s', async (_label, opts) => {
    await expect(verifier.verify(await token(opts))).rejects.toBeInstanceOf(TokenVerificationError);
  });

  it('rejects garbage input', async () => {
    await expect(verifier.verify('not.a.jwt')).rejects.toBeInstanceOf(TokenVerificationError);
  });

  it('rejects alg=none tokens', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({
        sub: USER_ID,
        role: 'authenticated',
        email: 'a@b.co',
        iss: `${SUPABASE_URL}/auth/v1`,
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    await expect(verifier.verify(`${header}.${body}.`)).rejects.toBeInstanceOf(
      TokenVerificationError,
    );
  });
});
