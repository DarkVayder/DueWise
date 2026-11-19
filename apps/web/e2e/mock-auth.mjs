// Minimal stand-in for Supabase Auth (GoTrue) used ONLY by the browser test suite.
// Implements the endpoints @supabase/supabase-js calls for email/password auth and issues
// HS256 JWTs with the same claims Supabase uses, signed with the test secret the API trusts.
// It is never bundled into the application.
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function startMockAuth({ port, secret, issuerBase }) {
  const users = new Map(); // email -> { user, password }
  const refreshTokens = new Map(); // token -> email

  const sign = (user) => {
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = b64url(
      JSON.stringify({
        iss: `${issuerBase}/auth/v1`,
        aud: 'authenticated',
        sub: user.id,
        email: user.email,
        role: 'authenticated',
        user_metadata: user.user_metadata,
        app_metadata: user.app_metadata,
        iat: now,
        exp: now + 3600,
      }),
    );
    const signature = createHmac('sha256', secret)
      .update(`${header}.${payload}`)
      .digest('base64url');
    return `${header}.${payload}.${signature}`;
  };

  const session = (user) => {
    const refresh_token = b64url(randomBytes(24));
    refreshTokens.set(refresh_token, user.email);
    return {
      access_token: sign(user),
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token,
      user,
    };
  };

  const verify = (token) => {
    const [h, p, s] = String(token).split('.');
    if (!h || !p || !s) return null;
    const expected = createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
    if (expected !== s) return null;
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
    return [...users.values()].find((u) => u.user.id === claims.sub)?.user ?? null;
  };

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
    }
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();

    const url = new URL(req.url, `http://${req.headers.host}`);
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || '{}') : {};
    }
    const json = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    const fail = (status, code, msg) =>
      json(status, { code: status, error_code: code, msg, error: code, error_description: msg });

    if (url.pathname === '/auth/v1/signup' && req.method === 'POST') {
      const email = String(body.email ?? '').toLowerCase();
      if (!email || String(body.password ?? '').length < 6)
        return fail(422, 'validation_failed', 'Invalid email or password');
      if (users.has(email)) return fail(422, 'user_already_exists', 'User already registered');
      const now = new Date().toISOString();
      const user = {
        id: randomUUID(),
        aud: 'authenticated',
        role: 'authenticated',
        email,
        email_confirmed_at: now,
        phone: '',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: body.data ?? {},
        identities: [],
        created_at: now,
        updated_at: now,
      };
      users.set(email, { user, password: body.password });
      return json(200, session(user));
    }

    if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'password') {
        const record = users.get(String(body.email ?? '').toLowerCase());
        if (!record || record.password !== body.password)
          return fail(400, 'invalid_credentials', 'Invalid login credentials');
        return json(200, session(record.user));
      }
      if (grant === 'refresh_token') {
        const email = refreshTokens.get(body.refresh_token);
        if (!email) return fail(400, 'refresh_token_not_found', 'Invalid Refresh Token');
        refreshTokens.delete(body.refresh_token);
        return json(200, session(users.get(email).user));
      }
      return fail(400, 'unsupported_grant_type', 'Unsupported grant type');
    }

    if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
      const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      const user = verify(token);
      return user ? json(200, user) : fail(401, 'bad_jwt', 'Invalid token');
    }

    if (url.pathname === '/auth/v1/logout') return void res.writeHead(204).end();

    fail(404, 'not_found', 'Not found');
  });

  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}
