import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { SignJWT } from 'jose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

interface TestUser {
  id: string;
  email: string;
  token: string;
}

async function makeUser(name: string): Promise<TestUser> {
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
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET));
  return { id, email, token };
}

describe('Auth and workspaces (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: TestUser;
  let bob: TestUser;

  const api = () => request(app.getHttpServer());
  const as = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    alice = await makeUser('Alice');
    bob = await makeUser('Bob');
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('authentication', () => {
    it('serves health without a token', async () => {
      const res = await api().get('/api/v1/health').expect(200);
      expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
    });

    it('rejects requests without a bearer token', async () => {
      await api().get('/api/v1/workspaces').expect(401);
    });

    it('rejects tokens signed with another secret', async () => {
      const forged = await new SignJWT({ role: 'authenticated', email: 'x@example.com' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(randomUUID())
        .setIssuer(`${process.env.SUPABASE_URL}/auth/v1`)
        .setAudience('authenticated')
        .setExpirationTime('10m')
        .sign(new TextEncoder().encode('attacker-controlled-secret-value-xyz'));
      await api().get('/api/v1/workspaces').set('Authorization', `Bearer ${forged}`).expect(401);
    });

    it('provisions a profile and personal workspace on first request', async () => {
      const me = await api().get('/api/v1/users/me').set(as(alice)).expect(200);
      expect(me.body).toMatchObject({ id: alice.id, email: alice.email, displayName: 'Alice' });

      const list = await api().get('/api/v1/workspaces').set(as(alice)).expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({ type: 'PERSONAL', role: 'OWNER', ownerId: alice.id });
    });

    it('handles concurrent first requests for the same new user', async () => {
      const carol = await makeUser('Carol');
      const results = await Promise.all(
        Array.from({ length: 3 }, () => api().get('/api/v1/users/me').set(as(carol))),
      );
      expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
      const personal = await prisma.workspace.count({
        where: { ownerId: carol.id, type: 'PERSONAL' },
      });
      expect(personal).toBe(1);
    });
  });

  describe('workspace lifecycle', () => {
    let workspaceId: string;

    it('creates a team workspace with the creator as owner', async () => {
      const res = await api()
        .post('/api/v1/workspaces')
        .set(as(alice))
        .send({ name: '  Lagos Property Search  ' })
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'Lagos Property Search',
        type: 'TEAM',
        role: 'OWNER',
      });
      expect(res.body.slug).toMatch(/^lagos-property-search-[0-9a-f]{6}$/);
      workspaceId = res.body.id;

      const audit = await prisma.auditLog.findFirst({
        where: { workspaceId, action: 'workspace.created' },
      });
      expect(audit?.actorId).toBe(alice.id);
    });

    it('validates input and rejects unknown fields', async () => {
      await api().post('/api/v1/workspaces').set(as(alice)).send({ name: 'x' }).expect(400);
      await api()
        .post('/api/v1/workspaces')
        .set(as(alice))
        .send({ name: 'Valid name', ownerId: bob.id })
        .expect(400);
    });

    it('lets the owner read, rename and list members', async () => {
      await api().get(`/api/v1/workspaces/${workspaceId}`).set(as(alice)).expect(200);
      const renamed = await api()
        .patch(`/api/v1/workspaces/${workspaceId}`)
        .set(as(alice))
        .send({ name: 'Lagos Rentals' })
        .expect(200);
      expect(renamed.body.name).toBe('Lagos Rentals');

      const members = await api()
        .get(`/api/v1/workspaces/${workspaceId}/members`)
        .set(as(alice))
        .expect(200);
      expect(members.body).toEqual([
        expect.objectContaining({ userId: alice.id, email: alice.email, role: 'OWNER' }),
      ]);
    });

    describe('isolation', () => {
      it('hides the workspace from non-members (404, not 403)', async () => {
        await api().get(`/api/v1/workspaces/${workspaceId}`).set(as(bob)).expect(404);
        await api().get(`/api/v1/workspaces/${workspaceId}/members`).set(as(bob)).expect(404);
        await api()
          .patch(`/api/v1/workspaces/${workspaceId}`)
          .set(as(bob))
          .send({ name: 'Hijacked' })
          .expect(404);

        const unchanged = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
        expect(unchanged.name).toBe('Lagos Rentals');
      });

      it('does not list other users workspaces', async () => {
        const res = await api().get('/api/v1/workspaces').set(as(bob)).expect(200);
        expect(res.body.map((w: { id: string }) => w.id)).not.toContain(workspaceId);
      });

      it('returns 404 for unknown ids and 400 for malformed ids', async () => {
        await api().get(`/api/v1/workspaces/${randomUUID()}`).set(as(alice)).expect(404);
        await api().get('/api/v1/workspaces/not-a-uuid').set(as(alice)).expect(400);
      });
    });

    describe('roles', () => {
      it('lets members and viewers read but not rename', async () => {
        await prisma.workspaceMember.create({
          data: { workspaceId, userId: bob.id, role: 'MEMBER' },
        });
        await api().get(`/api/v1/workspaces/${workspaceId}`).set(as(bob)).expect(200);
        await api()
          .patch(`/api/v1/workspaces/${workspaceId}`)
          .set(as(bob))
          .send({ name: 'Member rename' })
          .expect(403);
      });

      it('lets admins rename', async () => {
        await prisma.workspaceMember.update({
          where: { workspaceId_userId: { workspaceId, userId: bob.id } },
          data: { role: 'ADMIN' },
        });
        const res = await api()
          .patch(`/api/v1/workspaces/${workspaceId}`)
          .set(as(bob))
          .send({ name: 'Admin rename' })
          .expect(200);
        expect(res.body).toMatchObject({ name: 'Admin rename', role: 'ADMIN' });
      });
    });
  });

  it('publishes an OpenAPI document', async () => {
    const res = await api().get('/api/docs/openapi.json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/workspaces',
        '/api/v1/workspaces/{id}',
        '/api/v1/workspaces/{id}/members',
        '/api/v1/users/me',
        '/api/v1/health',
      ]),
    );
  });
});
