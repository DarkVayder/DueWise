import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Backend-for-frontend proxy: lets client components call the Duewise API without ever holding
 * the access token in JavaScript. The token is read from the HTTP-only session cookie on the
 * server and forwarded as a bearer token.
 *
 * - Only same-origin requests are accepted for state-changing methods (CSRF protection).
 * - Paths are restricted to simple API segments; nothing else on the API host is reachable.
 * - The API remains the authority for authentication and workspace access.
 */

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
const SEGMENT = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_BODY = 100_000;
const PASS_HEADERS = ['content-type', 'content-disposition', 'content-length', 'cache-control'];

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  if (!origin) return site === 'same-origin';
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false;
  }
}

async function forward(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (!path.length || path.length > 8 || !path.every((s) => SEGMENT.test(s))) {
    return NextResponse.json({ statusCode: 400, message: 'Invalid path' }, { status: 400 });
  }
  if (req.method !== 'GET' && !sameOrigin(req)) {
    return NextResponse.json(
      { statusCode: 403, message: 'Cross-site request blocked' },
      { status: 403 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const session = supabase ? (await supabase.auth.getSession()).data.session : null;
  if (!session) {
    return NextResponse.json(
      { statusCode: 401, message: 'Please sign in again.' },
      { status: 401 },
    );
  }

  let body: string | undefined;
  if (req.method !== 'GET' && req.method !== 'DELETE') {
    body = await req.text();
    if (body.length > MAX_BODY) {
      return NextResponse.json({ statusCode: 413, message: 'Request too large' }, { status: 413 });
    }
  }

  const url = `${API_URL}/api/v1/${path.join('/')}${req.nextUrl.search}`;
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: req.method,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body,
      cache: 'no-store',
      redirect: 'manual',
    });
  } catch {
    return NextResponse.json(
      { statusCode: 503, message: 'The Duewise API is unreachable. Please try again shortly.' },
      { status: 503 },
    );
  }

  const headers = new Headers();
  for (const name of PASS_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('cache-control', 'no-store');
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
export const DELETE = forward;
