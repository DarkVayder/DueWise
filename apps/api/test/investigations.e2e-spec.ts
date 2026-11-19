import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { JobQueueService } from '../src/modules/research/job-queue.service';
import { ResearchWorkerService } from '../src/modules/research/research-worker.service';
import {
  api,
  auth,
  createTestApp,
  fakeResolver,
  makeUser,
  personalWorkspaceId,
  TestUser,
} from './helpers';

describe('Investigations and demo research (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let worker: ResearchWorkerService;
  let queue: JobQueueService;
  let alice: TestUser;
  let bob: TestUser;
  let aliceWs: string;

  const base = () => ({
    workspaceId: aliceWs,
    title: 'Should I join Northwind Analytics?',
    category: 'company',
    query: 'Northwind Analytics company reviews',
    region: 'ng',
  });

  const create = async (overrides: Record<string, unknown> = {}, user = alice) =>
    (
      await api(app)
        .post('/api/v1/investigations')
        .set(auth(user))
        .send({ ...base(), ...overrides })
        .expect(201)
    ).body as { id: string; status: string; region: string };

  beforeAll(async () => {
    app = await createTestApp({
      resolver: fakeResolver({
        'northwind-analytics.example': ['93.184.215.14'],
        'rebind.example': ['93.184.215.14', '10.0.0.7'],
      }),
    });
    prisma = app.get(PrismaService);
    worker = app.get(ResearchWorkerService);
    queue = app.get(JobQueueService);
    alice = await makeUser('Alice');
    bob = await makeUser('Bob');
    aliceWs = await personalWorkspaceId(app, alice);
    await personalWorkspaceId(app, bob);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('CRUD and validation', () => {
    it('creates an investigation in DRAFT with normalised input', async () => {
      const res = await api(app)
        .post('/api/v1/investigations')
        .set(auth(alice))
        .send({
          ...base(),
          subjectUrl: 'https://northwind-analytics.example/about',
          language: 'en',
        })
        .expect(201);
      expect(res.body).toMatchObject({
        status: 'DRAFT',
        region: 'NG',
        language: 'en',
        mode: 'INVESTIGATE',
        providerMode: null,
        createdById: alice.id,
      });
    });

    it.each([
      [{ category: 'astrology' }, 'unknown category'],
      [{ region: 'EU' }, 'non-country region'],
      [{ region: 'XX' }, 'unassigned region'],
      [{ query: 'a' }, 'short query'],
      [{ language: 'english!' }, 'bad language'],
      [{ subjectUrl: 'http://127.0.0.1/admin' }, 'loopback URL'],
      [{ subjectUrl: 'http://169.254.169.254/latest/meta-data' }, 'metadata URL'],
      [{ subjectUrl: 'file:///etc/passwd' }, 'file URL'],
      [{ subjectUrl: 'https://rebind.example/' }, 'host resolving to a private address'],
      [{ subjectUrl: 'https://unresolvable.example/' }, 'unresolvable host'],
      [{ providerMode: 'LIVE' }, 'unknown field'],
    ] as Array<[Record<string, string>, string]>)('rejects %j (%s)', async (overrides, _reason) => {
      await api(app)
        .post('/api/v1/investigations')
        .set(auth(alice))
        .send({ ...base(), ...overrides })
        .expect(400);
    });

    it('lists, filters and searches within a workspace', async () => {
      await create({
        title: 'Lumen laptop check',
        category: 'product',
        query: 'Lumen 14 laptop review',
      });
      const all = await api(app)
        .get('/api/v1/investigations')
        .query({ workspaceId: aliceWs })
        .set(auth(alice))
        .expect(200);
      expect(all.body.total).toBeGreaterThanOrEqual(2);

      const products = await api(app)
        .get('/api/v1/investigations')
        .query({ workspaceId: aliceWs, category: 'product' })
        .set(auth(alice))
        .expect(200);
      expect(products.body.items.every((i: { category: string }) => i.category === 'product')).toBe(
        true,
      );

      const search = await api(app)
        .get('/api/v1/investigations')
        .query({ workspaceId: aliceWs, q: 'LUMEN' })
        .set(auth(alice))
        .expect(200);
      expect(search.body.items[0].title).toBe('Lumen laptop check');
    });

    it('updates and clears optional fields', async () => {
      const inv = await create({ description: 'Initial' });
      const res = await api(app)
        .patch(`/api/v1/investigations/${inv.id}`)
        .set(auth(alice))
        .send({ title: 'Renamed', description: '', region: '' })
        .expect(200);
      expect(res.body).toMatchObject({ title: 'Renamed', description: null, region: null });
    });

    it('deletes an investigation', async () => {
      const inv = await create();
      await api(app).delete(`/api/v1/investigations/${inv.id}`).set(auth(alice)).expect(204);
      await api(app).get(`/api/v1/investigations/${inv.id}`).set(auth(alice)).expect(404);
    });
  });

  describe('workspace isolation', () => {
    let invId: string;
    beforeAll(async () => {
      invId = (await create()).id;
    });

    it.each([
      ['get', (id: string) => api(app).get(`/api/v1/investigations/${id}`)],
      [
        'patch',
        (id: string) => api(app).patch(`/api/v1/investigations/${id}`).send({ title: 'Hijack' }),
      ],
      ['delete', (id: string) => api(app).delete(`/api/v1/investigations/${id}`)],
      [
        'run',
        (id: string) =>
          api(app).post(`/api/v1/investigations/${id}/run`).send({ providerMode: 'DEMO' }),
      ],
      ['status', (id: string) => api(app).get(`/api/v1/investigations/${id}/status`)],
      ['sources', (id: string) => api(app).get(`/api/v1/investigations/${id}/sources`)],
    ])('returns 404 to non-members for %s', async (_name, call) => {
      await call(invId).set(auth(bob)).expect(404);
    });

    it('does not let non-members list or create in the workspace', async () => {
      await api(app)
        .get('/api/v1/investigations')
        .query({ workspaceId: aliceWs })
        .set(auth(bob))
        .expect(404);
      await api(app).post('/api/v1/investigations').set(auth(bob)).send(base()).expect(404);
    });

    it('lets viewers read but not create, edit or run', async () => {
      await prisma.workspaceMember.create({
        data: { workspaceId: aliceWs, userId: bob.id, role: 'VIEWER' },
      });
      try {
        await api(app).get(`/api/v1/investigations/${invId}`).set(auth(bob)).expect(200);
        await api(app).post('/api/v1/investigations').set(auth(bob)).send(base()).expect(403);
        await api(app)
          .patch(`/api/v1/investigations/${invId}`)
          .set(auth(bob))
          .send({ title: 'x y z' })
          .expect(403);
        await api(app)
          .post(`/api/v1/investigations/${invId}/run`)
          .set(auth(bob))
          .send({})
          .expect(403);
      } finally {
        await prisma.workspaceMember.deleteMany({
          where: { workspaceId: aliceWs, userId: bob.id },
        });
      }
    });

    it('lets members delete only their own investigations', async () => {
      await prisma.workspaceMember.create({
        data: { workspaceId: aliceWs, userId: bob.id, role: 'MEMBER' },
      });
      try {
        await api(app).delete(`/api/v1/investigations/${invId}`).set(auth(bob)).expect(403);
        const own = await create({}, bob);
        await api(app).delete(`/api/v1/investigations/${own.id}`).set(auth(bob)).expect(204);
      } finally {
        await prisma.workspaceMember.deleteMany({
          where: { workspaceId: aliceWs, userId: bob.id },
        });
      }
    });
  });

  describe('demo research run', () => {
    let invId: string;

    it('queues a demo run and reports persisted status', async () => {
      invId = (await create()).id;
      const res = await api(app)
        .post(`/api/v1/investigations/${invId}/run`)
        .set(auth(alice))
        .send({})
        .expect(202);
      // AUTO falls back to DEMO because live research is not configured in tests.
      expect(res.body).toMatchObject({
        status: 'QUEUED',
        providerMode: 'DEMO',
        job: { status: 'QUEUED', progress: 0, attempts: 0 },
      });
    });

    it('rejects a second run while one is queued, and edits while queued', async () => {
      await api(app)
        .post(`/api/v1/investigations/${invId}/run`)
        .set(auth(alice))
        .send({})
        .expect(409);
      await api(app)
        .patch(`/api/v1/investigations/${invId}`)
        .set(auth(alice))
        .send({ title: 'Changed' })
        .expect(409);
    });

    it('processes the job and persists sources with provenance', async () => {
      expect(await worker.drain()).toBe(1);

      const status = await api(app)
        .get(`/api/v1/investigations/${invId}/status`)
        .set(auth(alice))
        .expect(200);
      expect(status.body).toMatchObject({
        status: 'COMPLETED',
        providerMode: 'DEMO',
        job: {
          status: 'SUCCEEDED',
          progress: 100,
          stage: 'completed',
          attempts: 1,
          errorMessage: null,
        },
        // Category templates plan three searches (RESEARCH_MAX_QUERIES default).
        counts: { searchQueries: 3, sources: 5, sourcesRetrieved: 4 },
      });

      const sources = await api(app)
        .get(`/api/v1/investigations/${invId}/sources`)
        .set(auth(alice))
        .expect(200);
      const items = sources.body.items as Array<Record<string, unknown>>;
      expect(items.map((s) => s.searchPosition)).toEqual([1, 2, 3, 4, 5]);
      expect(items.every((s) => s.providerMode === 'DEMO')).toBe(true);
      expect(items[0]).not.toHaveProperty('contentMarkdown');
      expect(items.find((s) => s.domain === 'techdesk-africa.example')).toMatchObject({
        url: 'https://techdesk-africa.example/news/northwind-analytics-seed-round?utm_source=search',
        status: 'RETRIEVED',
      });
      // The careers page is listed in search results but has no recorded content.
      expect(items[4]).toMatchObject({
        status: 'FAILED',
        failureReason: 'This page is not part of the demo dataset.',
      });

      const registry = items.find((s) => s.domain === 'registry.ng-business.example')!;
      const detail = await api(app)
        .get(`/api/v1/investigations/${invId}/sources/${registry.id as string}`)
        .set(auth(alice))
        .expect(200);
      expect(detail.body.contentMarkdown).toContain('14 March 2017');
      expect(detail.body.contentHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('filters sources by status and hides sources of other investigations', async () => {
      const failed = await api(app)
        .get(`/api/v1/investigations/${invId}/sources`)
        .query({ status: 'FAILED' })
        .set(auth(alice))
        .expect(200);
      expect(failed.body.total).toBe(1);

      const other = await create();
      const sourceId = failed.body.items[0].id as string;
      await api(app)
        .get(`/api/v1/investigations/${other.id}/sources/${sourceId}`)
        .set(auth(alice))
        .expect(404);
    });

    it('re-running starts from a clean slate', async () => {
      await api(app)
        .post(`/api/v1/investigations/${invId}/run`)
        .set(auth(alice))
        .send({ providerMode: 'DEMO' })
        .expect(202);
      const queued = await api(app)
        .get(`/api/v1/investigations/${invId}/status`)
        .set(auth(alice))
        .expect(200);
      expect(queued.body.counts).toEqual({ searchQueries: 0, sources: 0, sourcesRetrieved: 0 });
      await worker.drain();
      const done = await api(app)
        .get(`/api/v1/investigations/${invId}/status`)
        .set(auth(alice))
        .expect(200);
      expect(done.body.counts.sources).toBe(5);
    });

    it('uses the user-supplied URL as an additional source', async () => {
      const inv = await create({ subjectUrl: 'https://northwind-analytics.example/about' });
      await api(app)
        .post(`/api/v1/investigations/${inv.id}/run`)
        .set(auth(alice))
        .send({})
        .expect(202);
      await worker.drain();
      const sources = await api(app)
        .get(`/api/v1/investigations/${inv.id}/sources`)
        .set(auth(alice))
        .expect(200);
      // The subject URL duplicates the first search result, so it is stored once.
      expect(sources.body.total).toBe(5);
      expect(sources.body.items[0]).toMatchObject({ searchPosition: 0, status: 'RETRIEVED' });
    });
  });

  describe('provider availability', () => {
    it('refuses AUTO when neither live nor demo data is available', async () => {
      const inv = await create({ query: 'Some unknown company that has no demo data' });
      const res = await api(app)
        .post(`/api/v1/investigations/${inv.id}/run`)
        .set(auth(alice))
        .send({})
        .expect(409);
      expect(res.body).toMatchObject({ error: 'PROVIDER_UNAVAILABLE' });
      expect(res.body.message).toMatch(/not configured.*No demo data/);
    });

    it('refuses LIVE without silently falling back to demo', async () => {
      const inv = await create();
      const res = await api(app)
        .post(`/api/v1/investigations/${inv.id}/run`)
        .set(auth(alice))
        .send({ providerMode: 'LIVE' })
        .expect(409);
      expect(res.body.message).toMatch(/not configured/);
      const status = await api(app)
        .get(`/api/v1/investigations/${inv.id}/status`)
        .set(auth(alice))
        .expect(200);
      expect(status.body).toMatchObject({ status: 'DRAFT', job: null });
    });

    it('reports provider health without exposing secrets', async () => {
      await api(app).get('/api/v1/health/providers').expect(401);
      const res = await api(app).get('/api/v1/health/providers').set(auth(alice)).expect(200);
      expect(res.body).toMatchObject({
        state: 'DEMO',
        live: { provider: 'oxylabs', configured: false, enabled: false, available: false },
        demo: { available: true },
      });
      expect(res.body.demo.datasets.map((d: { id: string }) => d.id)).toContain(
        'northwind-analytics',
      );
      expect(JSON.stringify(res.body)).not.toMatch(/key|secret|token/i);
    });
  });

  describe('job processing', () => {
    it('claims each job exactly once', async () => {
      const inv = await create();
      await api(app)
        .post(`/api/v1/investigations/${inv.id}/run`)
        .set(auth(alice))
        .send({})
        .expect(202);
      const first = await queue.claim('worker-a');
      const second = await queue.claim('worker-b');
      expect(first?.investigationId).toBe(inv.id);
      expect(second).toBeNull();

      const investigation = await prisma.investigation.findUniqueOrThrow({ where: { id: inv.id } });
      expect(investigation.status).toBe('RUNNING');

      // Another worker cannot complete a job it does not own.
      await queue.succeed(first!, 'worker-b');
      expect(
        (await prisma.researchJob.findUniqueOrThrow({ where: { id: first!.id } })).status,
      ).toBe('RUNNING');

      // Retryable failure → re-queued with backoff.
      await queue.fail(first!, 'worker-a', 'Temporary problem', true);
      const retried = await prisma.researchJob.findUniqueOrThrow({ where: { id: first!.id } });
      expect(retried).toMatchObject({
        status: 'QUEUED',
        errorMessage: 'Temporary problem',
        lockedBy: null,
      });
      expect(retried.runAfter.getTime()).toBeGreaterThan(Date.now());
      expect(await queue.claim('worker-a')).toBeNull(); // not runnable until runAfter
      await prisma.researchJob.delete({ where: { id: first!.id } });
    });

    it('recovers jobs abandoned by a crashed worker', async () => {
      const inv = await create();
      const stale = new Date(Date.now() - 60 * 60_000);
      const requeue = await prisma.researchJob.create({
        data: {
          investigationId: inv.id,
          requestedById: alice.id,
          providerMode: 'DEMO',
          status: 'RUNNING',
          attempts: 1,
          maxAttempts: 3,
          lockedAt: stale,
          lockedBy: 'dead-worker',
        },
      });
      const exhausted = await prisma.researchJob.create({
        data: {
          investigationId: (await create()).id,
          requestedById: alice.id,
          providerMode: 'DEMO',
          status: 'RUNNING',
          attempts: 3,
          maxAttempts: 3,
          lockedAt: stale,
          lockedBy: 'dead-worker',
        },
      });

      expect(await queue.recoverStale()).toBe(2);
      expect(
        await prisma.researchJob.findUniqueOrThrow({ where: { id: requeue.id } }),
      ).toMatchObject({
        status: 'QUEUED',
        lockedBy: null,
      });
      expect(
        await prisma.researchJob.findUniqueOrThrow({ where: { id: exhausted.id } }),
      ).toMatchObject({
        status: 'FAILED',
        errorMessage: expect.stringMatching(/stopped unexpectedly/),
      });

      // The recovered job is then processed to completion.
      await worker.drain();
      expect((await prisma.investigation.findUniqueOrThrow({ where: { id: inv.id } })).status).toBe(
        'COMPLETED',
      );
    });
  });

  describe('usage', () => {
    it('reports workspace usage to members only', async () => {
      const res = await api(app)
        .get('/api/v1/usage')
        .query({ workspaceId: aliceWs })
        .set(auth(alice))
        .expect(200);
      expect(res.body.demo.runsThisMonth).toBeGreaterThanOrEqual(1);
      expect(res.body.live).toMatchObject({ searchesThisMonth: 0, scrapesThisMonth: 0 });
      await api(app)
        .get('/api/v1/usage')
        .query({ workspaceId: aliceWs })
        .set(auth(bob))
        .expect(404);
      await api(app)
        .get('/api/v1/usage/history')
        .query({ workspaceId: aliceWs })
        .set(auth(alice))
        .expect(200);
    });
  });

  describe('rate limits', () => {
    it('limits investigation creation per user', async () => {
      const carol = await makeUser('Carol');
      const ws = await personalWorkspaceId(app, carol);
      await prisma.investigation.createMany({
        data: Array.from({ length: 30 }, () => ({
          workspaceId: ws,
          createdById: carol.id,
          title: `Bulk ${randomUUID().slice(0, 6)}`,
          category: 'general',
          query: 'bulk query',
        })),
      });
      await api(app)
        .post('/api/v1/investigations')
        .set(auth(carol))
        .send({ ...base(), workspaceId: ws })
        .expect(429);
    });
  });
});
