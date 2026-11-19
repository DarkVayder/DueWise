import { INestApplication } from '@nestjs/common';
import { ResearchWorkerService } from '../src/modules/research/research-worker.service';
import { api, auth, createTestApp, makeUser, personalWorkspaceId, TestUser } from './helpers';

const binary = (
  res: { on: (e: string, cb: (c?: Buffer) => void) => void },
  cb: (err: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on('data', (c?: Buffer) => c && chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('Profile, workspace management, report library and export (e2e)', () => {
  let app: INestApplication;
  let worker: ResearchWorkerService;
  let owner: TestUser;
  let colleague: TestUser;
  let outsider: TestUser;
  let personalWs: string;
  let teamWs: string;

  beforeAll(async () => {
    app = await createTestApp();
    worker = app.get(ResearchWorkerService);
    owner = await makeUser('Owner');
    colleague = await makeUser('Colleague');
    outsider = await makeUser('Outsider');
    personalWs = await personalWorkspaceId(app, owner);
    await personalWorkspaceId(app, colleague); // provisions the account
    await personalWorkspaceId(app, outsider);
    teamWs = (
      await api(app)
        .post('/api/v1/workspaces')
        .set(auth(owner))
        .send({ name: 'Due diligence team' })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('profile and research preferences', () => {
    it('returns default preferences and updates them', async () => {
      const me = await api(app).get('/api/v1/users/me').set(auth(owner)).expect(200);
      expect(me.body.preferences).toEqual({
        defaultRegion: null,
        defaultLanguage: null,
        defaultProviderMode: 'AUTO',
      });

      const updated = await api(app)
        .patch('/api/v1/users/me')
        .set(auth(owner))
        .send({
          displayName: '  Ada  ',
          preferences: { defaultRegion: 'ng', defaultProviderMode: 'DEMO' },
        })
        .expect(200);
      expect(updated.body).toMatchObject({
        displayName: 'Ada',
        preferences: { defaultRegion: 'NG', defaultLanguage: null, defaultProviderMode: 'DEMO' },
      });

      // Partial updates merge with existing preferences.
      const merged = await api(app)
        .patch('/api/v1/users/me')
        .set(auth(owner))
        .send({ preferences: { defaultLanguage: 'en' } })
        .expect(200);
      expect(merged.body.preferences).toEqual({
        defaultRegion: 'NG',
        defaultLanguage: 'en',
        defaultProviderMode: 'DEMO',
      });
    });

    it('validates preferences', async () => {
      await api(app)
        .patch('/api/v1/users/me')
        .set(auth(owner))
        .send({ preferences: { defaultRegion: 'EU' } })
        .expect(400);
      await api(app)
        .patch('/api/v1/users/me')
        .set(auth(owner))
        .send({ preferences: { defaultProviderMode: 'FAST' } })
        .expect(400);
      await api(app)
        .patch('/api/v1/users/me')
        .set(auth(owner))
        .send({ email: 'x@y.z' })
        .expect(400);
    });
  });

  describe('workspace members', () => {
    let memberId: string;

    it('adds an existing user by email', async () => {
      const res = await api(app)
        .post(`/api/v1/workspaces/${teamWs}/members`)
        .set(auth(owner))
        .send({ email: colleague.email.toUpperCase(), role: 'MEMBER' })
        .expect(201);
      expect(res.body).toMatchObject({ userId: colleague.id, role: 'MEMBER' });
      memberId = res.body.id;
      await api(app).get(`/api/v1/workspaces/${teamWs}`).set(auth(colleague)).expect(200);
    });

    it('rejects duplicates, unknown emails, owner role and personal workspaces', async () => {
      await api(app)
        .post(`/api/v1/workspaces/${teamWs}/members`)
        .set(auth(owner))
        .send({ email: colleague.email, role: 'MEMBER' })
        .expect(409);
      await api(app)
        .post(`/api/v1/workspaces/${teamWs}/members`)
        .set(auth(owner))
        .send({ email: 'nobody@example.com', role: 'MEMBER' })
        .expect(404);
      await api(app)
        .post(`/api/v1/workspaces/${teamWs}/members`)
        .set(auth(owner))
        .send({ email: outsider.email, role: 'OWNER' })
        .expect(400);
      await api(app)
        .post(`/api/v1/workspaces/${personalWs}/members`)
        .set(auth(owner))
        .send({ email: outsider.email, role: 'MEMBER' })
        .expect(400);
    });

    it('only lets admins manage members', async () => {
      await api(app)
        .post(`/api/v1/workspaces/${teamWs}/members`)
        .set(auth(colleague))
        .send({ email: outsider.email, role: 'VIEWER' })
        .expect(403);
      await api(app)
        .post(`/api/v1/workspaces/${teamWs}/members`)
        .set(auth(outsider))
        .send({ email: outsider.email, role: 'VIEWER' })
        .expect(404);
    });

    it('changes roles but never the owner or oneself', async () => {
      const promoted = await api(app)
        .patch(`/api/v1/workspaces/${teamWs}/members/${memberId}`)
        .set(auth(owner))
        .send({ role: 'ADMIN' })
        .expect(200);
      expect(promoted.body.role).toBe('ADMIN');

      const members = (
        await api(app).get(`/api/v1/workspaces/${teamWs}/members`).set(auth(owner)).expect(200)
      ).body;
      const ownerMember = members.find((m: { role: string }) => m.role === 'OWNER');
      await api(app)
        .patch(`/api/v1/workspaces/${teamWs}/members/${ownerMember.id}`)
        .set(auth(colleague))
        .send({ role: 'VIEWER' })
        .expect(403);
      await api(app)
        .patch(`/api/v1/workspaces/${teamWs}/members/${memberId}`)
        .set(auth(colleague))
        .send({ role: 'VIEWER' })
        .expect(403);
      await api(app)
        .delete(`/api/v1/workspaces/${teamWs}/members/${ownerMember.id}`)
        .set(auth(colleague))
        .expect(403);
    });

    it('lets a member leave and records the change', async () => {
      await api(app)
        .delete(`/api/v1/workspaces/${teamWs}/members/${memberId}`)
        .set(auth(colleague))
        .expect(204);
      await api(app).get(`/api/v1/workspaces/${teamWs}`).set(auth(colleague)).expect(404);
    });
  });

  describe('report library and export', () => {
    let investigationId: string;

    beforeAll(async () => {
      const inv = await api(app)
        .post('/api/v1/investigations')
        .set(auth(owner))
        .send({
          workspaceId: personalWs,
          title: 'Northwind – due diligence',
          category: 'company',
          query: 'Northwind Analytics company reviews',
        })
        .expect(201);
      investigationId = inv.body.id;
      await api(app)
        .post(`/api/v1/investigations/${investigationId}/run`)
        .set(auth(owner))
        .send({ providerMode: 'DEMO' })
        .expect(202);
      await worker.drain();
    });

    it('lists the latest report per investigation with search', async () => {
      const res = await api(app)
        .get('/api/v1/reports')
        .query({ workspaceId: personalWs })
        .set(auth(owner))
        .expect(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0]).toMatchObject({
        investigationId,
        version: 1,
        category: 'company',
        providerMode: 'DEMO',
      });
      expect(res.body.items[0].headline).toMatch(/Based on 4 retrieved sources/);

      const none = await api(app)
        .get('/api/v1/reports')
        .query({ workspaceId: personalWs, q: 'lumen' })
        .set(auth(owner))
        .expect(200);
      expect(none.body.total).toBe(0);
      await api(app)
        .get('/api/v1/reports')
        .query({ workspaceId: personalWs })
        .set(auth(outsider))
        .expect(404);
    });

    it('exports a PDF', async () => {
      const res = await api(app)
        .post(`/api/v1/investigations/${investigationId}/export`)
        .set(auth(owner))
        .send({ format: 'pdf' })
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="duewise-northwind-due-diligence-v1.pdf"',
      );
      const body = res.body as Buffer;
      expect(body.subarray(0, 5).toString()).toBe('%PDF-');
      expect(body.length).toBeGreaterThan(3_000);
    });

    it('exports Markdown and enforces access', async () => {
      const res = await api(app)
        .post(`/api/v1/investigations/${investigationId}/export`)
        .set(auth(owner))
        .send({ format: 'markdown' })
        .expect(200);
      expect(res.headers['content-type']).toMatch(/^text\/markdown/);
      expect(res.text).toContain('## Sources');
      await api(app)
        .post(`/api/v1/investigations/${investigationId}/export`)
        .set(auth(owner))
        .send({ format: 'docx' })
        .expect(400);
      await api(app)
        .post(`/api/v1/investigations/${investigationId}/export`)
        .set(auth(owner))
        .send({ format: 'pdf', version: 9 })
        .expect(404);
      await api(app)
        .post(`/api/v1/investigations/${investigationId}/export`)
        .set(auth(outsider))
        .send({ format: 'pdf' })
        .expect(404);
    });

    it('lists comparisons per workspace for members only', async () => {
      const res = await api(app)
        .get('/api/v1/comparisons')
        .query({ workspaceId: personalWs })
        .set(auth(owner))
        .expect(200);
      expect(res.body).toEqual([]);
      await api(app)
        .get('/api/v1/comparisons')
        .query({ workspaceId: personalWs })
        .set(auth(outsider))
        .expect(404);
    });
  });
});
