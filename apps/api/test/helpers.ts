import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { SignJWT } from 'jose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { APP_ENV, loadEnv } from '../src/config/env';
import { URL_RESOLVER, UrlResolver } from '../src/modules/investigations/investigations.service';
import { FetchLike } from '../src/modules/providers/oxylabs/oxylabs.client';
import { PROVIDER_FETCH, PROVIDER_SLEEP } from '../src/modules/providers/provider.factory';

export interface TestUser {
  id: string;
  email: string;
  token: string;
}

export async function makeUser(name: string): Promise<TestUser> {
  const id = randomUUID();
  const email = `${name.toLowerCase()}-${id.slice(0, 8)}@example.com`;
  const token = await new SignJWT({
    role: 'authenticated',
    email,
    user_metadata: { full_name: name },
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuer(`${process.env.SUPABASE_URL}/auth/v1`)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('30m')
    .sign(new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET));
  return { id, email, token };
}

export const auth = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });

/** Deterministic DNS for tests: known hosts map to fixed addresses, everything else fails. */
export const fakeResolver =
  (map: Record<string, string[]>): UrlResolver =>
  async (host) => {
    const found = map[host];
    if (!found) throw new Error('ENOTFOUND');
    return found;
  };

export interface TestAppOptions {
  env?: Record<string, string>;
  fetch?: FetchLike;
  resolver?: UrlResolver;
}

/**
 * Boots the full application against the e2e database. Only one app may be open at a time:
 * the embedded test database serves a single connection.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(APP_ENV)
    .useValue(loadEnv({ ...process.env, ...options.env }))
    .overrideProvider(PROVIDER_FETCH)
    .useValue(options.fetch ?? null)
    .overrideProvider(PROVIDER_SLEEP)
    .useValue(async () => undefined)
    .overrideProvider(URL_RESOLVER)
    .useValue(options.resolver ?? fakeResolver({}))
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  configureApp(app);
  await app.init();
  return app;
}

export const api = (app: INestApplication) => request(app.getHttpServer());

export async function personalWorkspaceId(app: INestApplication, user: TestUser): Promise<string> {
  const res = await api(app).get('/api/v1/workspaces').set(auth(user)).expect(200);
  return (res.body as Array<{ id: string; type: string }>).find((w) => w.type === 'PERSONAL')!.id;
}
