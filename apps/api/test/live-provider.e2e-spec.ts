import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { FetchLike } from '../src/modules/providers/oxylabs/oxylabs.client';
import { ProviderStateService } from '../src/modules/providers/provider-state.service';
import { ResearchWorkerService } from '../src/modules/research/research-worker.service';
import { api, auth, createTestApp, makeUser, personalWorkspaceId, TestUser } from './helpers';

const API_KEY = 'e2e-fake-oxylabs-key';
const LONG = (title: string) => `# ${title}\n\n${'Relevant public information. '.repeat(20)}`;

type Scenario = 'ok' | 'auth' | 'quota' | 'flaky';

/**
 * In-memory stand-in for https://webapi.oxylabs.io implementing the documented contract:
 * bearer auth, POST /v1/search and POST /v1/scrape, and documented error statuses.
 */
class FakeOxylabs {
  scenario: Scenario = 'ok';
  calls: Array<{ path: string; body: Record<string, unknown>; authorization: string | null }> = [];
  private flakyFailures = 0;

  fetch: FetchLike = async (url, init) => {
    const path = new URL(url).pathname;
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    const authorization = new Headers(init.headers).get('authorization');
    this.calls.push({ path, body, authorization });

    if (authorization !== `Bearer ${API_KEY}` || this.scenario === 'auth')
      return new Response(null, { status: 401 });
    if (this.scenario === 'quota') return json(429, { status: 429, title: 'TOO_MANY_REQUESTS' });
    if (this.scenario === 'flaky' && this.flakyFailures++ < 1) return json(503, { status: 503 });

    if (path === '/v1/search') return json(200, this.search(body));
    if (path === '/v1/scrape') return json(200, this.scrape(body));
    return new Response(null, { status: 404 });
  };

  count(path: string) {
    return this.calls.filter((c) => c.path === path).length;
  }

  private search(body: Record<string, unknown>) {
    const allowed = new Set(['query', 'max_results', 'location']);
    for (const key of Object.keys(body))
      if (!allowed.has(key)) throw new Error(`unknown param ${key}`);
    const results = [
      ['Acme - About', 'https://acme-tech.example/about'],
      ['Acme - About (tracking)', 'https://www.acme-tech.example/about/?utm_source=ads'],
      ['Internal admin', 'http://10.0.0.5/admin'],
      ['Acme raises funding', 'https://news.example/acme-funding'],
      ['Acme app', 'https://app.acme-tech.example/'],
      ['Acme old domain', 'https://old-acme.example/'],
    ];
    return {
      state: 'done',
      results: results.map(([title, url], i) => ({
        title,
        url,
        outline: [`Snippet ${i + 1}`],
        metadata: { position: i + 1 },
      })),
      related_questions: [],
      related_searches: [],
      params: body,
      metadata: { timestamp: 1763372800, request_id: '7310000000000000001' },
    };
  }

  private scrape(body: Record<string, unknown>) {
    const url = String(body.url);
    const runJs = body.run_js === true;
    let markdown: string | null = LONG(url);
    let finalUrl = url;
    if (url.startsWith('https://app.acme-tech.example'))
      markdown = runJs ? LONG('Rendered app') : 'Loading…';
    if (url.startsWith('https://old-acme.example'))
      finalUrl = 'http://169.254.169.254/latest/meta-data';
    return {
      status: 200,
      results: [
        {
          markdown,
          html: null,
          json: null,
          screenshot: null,
          metadata: { page: 1, run_js: runJs, url: finalUrl },
        },
      ],
      params: body,
      metadata: { timestamp: 1763372801, request_id: '7310000000000000002' },
    };
  }
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Live research through the Oxylabs adapter (e2e)', () => {
  const fake = new FakeOxylabs();
  let app: INestApplication;
  let prisma: PrismaService;
  let worker: ResearchWorkerService;
  let state: ProviderStateService;
  let user: TestUser;
  let ws: string;

  const createAndRun = async (query: string, providerMode = 'LIVE', expectStatus = 202) => {
    const inv = await api(app)
      .post('/api/v1/investigations')
      .set(auth(user))
      .send({ workspaceId: ws, title: `Check ${query}`, category: 'company', query, region: 'NG' })
      .expect(201);
    const run = await api(app)
      .post(`/api/v1/investigations/${inv.body.id}/run`)
      .set(auth(user))
      .send({ providerMode })
      .expect(expectStatus);
    return { id: inv.body.id as string, run: run.body };
  };
  const statusOf = async (id: string) =>
    (await api(app).get(`/api/v1/investigations/${id}/status`).set(auth(user)).expect(200)).body;
  const sourcesOf = async (id: string) =>
    (await api(app).get(`/api/v1/investigations/${id}/sources`).set(auth(user)).expect(200)).body
      .items as Array<Record<string, unknown>>;

  beforeAll(async () => {
    app = await createTestApp({
      fetch: fake.fetch,
      env: {
        OXYLABS_WEB_API_KEY: API_KEY,
        OXYLABS_LIVE_ENABLED: 'true',
        OXYLABS_BASE_URL: 'https://webapi.fake.example',
        OXYLABS_MAX_REQUESTS_PER_DAY: '40',
        OXYLABS_QUOTA_429_WINDOW_MS: '0',
        LIVE_RUNS_PER_USER_PER_DAY: '100',
        INVESTIGATION_RUN_LIMIT_PER_HOUR: '100',
      },
    });
    prisma = app.get(PrismaService);
    worker = app.get(ResearchWorkerService);
    state = app.get(ProviderStateService);
    user = await makeUser('Live');
    ws = await personalWorkspaceId(app, user);
  });

  beforeEach(async () => {
    fake.scenario = 'ok';
    fake.calls = [];
    await state.reset();
    await prisma.usageRecord.deleteMany({});
  });

  afterAll(async () => {
    await app?.close();
  });

  it('collects live sources end to end', async () => {
    const { id, run } = await createAndRun('Acme Technologies reviews');
    expect(run).toMatchObject({ status: 'QUEUED', providerMode: 'LIVE' });
    await worker.drain();

    expect(await statusOf(id)).toMatchObject({
      status: 'COMPLETED',
      providerMode: 'LIVE',
      job: { status: 'SUCCEEDED', progress: 100 },
    });

    // Authentication and documented request bodies.
    expect(fake.calls.every((c) => c.authorization === `Bearer ${API_KEY}`)).toBe(true);
    expect(fake.calls[0]).toMatchObject({
      path: '/v1/search',
      body: { query: 'Acme Technologies reviews', max_results: 5, location: 'NG' },
    });
    expect(
      fake.calls
        .filter((c) => c.path === '/v1/scrape')
        .every((c) => (c.body.output as string[])[0] === 'markdown'),
    ).toBe(true);

    const sources = await sourcesOf(id);
    // Duplicate (www + tracking params) and the private-network URL were dropped before scraping.
    expect(sources.map((s) => s.url)).toEqual([
      'https://acme-tech.example/about',
      'https://news.example/acme-funding',
      'https://app.acme-tech.example/',
      'https://old-acme.example/',
    ]);
    expect(fake.calls.some((c) => String(c.body.url).includes('10.0.0.5'))).toBe(false);
    expect(sources.every((s) => s.providerMode === 'LIVE')).toBe(true);

    const app_ = sources.find((s) => s.url === 'https://app.acme-tech.example/')!;
    expect(app_.status).toBe('RETRIEVED');
    // The thin first response triggered exactly one JavaScript-rendered retry.
    expect(
      fake.calls.filter(
        (c) => c.body.url === 'https://app.acme-tech.example/' && c.body.run_js === true,
      ),
    ).toHaveLength(1);

    // A redirect into the cloud metadata range is rejected after retrieval.
    expect(sources.find((s) => s.url === 'https://old-acme.example/')).toMatchObject({
      status: 'SKIPPED',
      failureReason: expect.stringMatching(/redirected/),
    });

    // Every provider request was metered.
    const usage = await prisma.usageRecord.findMany({ where: { investigationId: id } });
    expect(usage).toHaveLength(fake.calls.length);
    expect(
      usage.every((u) => u.status === 'SUCCEEDED' && u.userId === user.id && u.workspaceId === ws),
    ).toBe(true);
  });

  it('reuses recent live results instead of paying for them again', async () => {
    await createAndRun('Acme Technologies reviews');
    await worker.drain();
    fake.calls = [];

    const { id } = await createAndRun('Acme Technologies reviews');
    await worker.drain();
    // No new search; the only request retries the page that was skipped last time
    // (failed or skipped pages are not cached because failures can be temporary).
    expect(fake.count('/v1/search')).toBe(0);
    expect(fake.calls.map((c) => c.body.url)).toEqual(['https://old-acme.example/']);
    const sources = await sourcesOf(id);
    const retrieved = sources.filter((s) => s.status === 'RETRIEVED');
    expect(retrieved).toHaveLength(3);
    expect(retrieved.every((s) => s.reused === true)).toBe(true);
    const search = await prisma.searchQuery.findFirstOrThrow({ where: { investigationId: id } });
    expect(search.reusedFromId).not.toBeNull();
  });

  it('retries transient provider failures', async () => {
    fake.scenario = 'flaky';
    const { id } = await createAndRun('Flaky Corp reviews');
    await worker.drain();
    expect((await statusOf(id)).status).toBe('COMPLETED');
    const statuses = (
      await prisma.usageRecord.findMany({
        where: { investigationId: id, operation: 'SEARCH' },
        orderBy: { createdAt: 'asc' },
      })
    ).map((u) => [u.status, u.httpStatus]);
    // The first search hit a 503 and was retried; the remaining planned searches succeeded.
    expect(statuses).toEqual([
      ['FAILED', 503],
      ['SUCCEEDED', 200],
      ['SUCCEEDED', 200],
      ['SUCCEEDED', 200],
    ]);
  });

  it('disables live mode after an authentication failure and keeps demo working', async () => {
    fake.scenario = 'auth';
    const { id } = await createAndRun('Auth Failure Corp');
    await worker.drain();
    expect(await statusOf(id)).toMatchObject({
      status: 'FAILED',
      job: {
        status: 'FAILED',
        attempts: 1,
        errorMessage: expect.stringMatching(/rejected the configured credentials/),
      },
    });
    expect(fake.count('/v1/search')).toBe(1); // 401 is never retried

    const health = (await api(app).get('/api/v1/health/providers').set(auth(user)).expect(200))
      .body;
    expect(health).toMatchObject({
      state: 'DEMO',
      live: { configured: true, enabled: true, autoDisabled: true, available: false },
    });

    await createAndRun('Another company', 'LIVE', 409);
    const demo = await createAndRun('Northwind Analytics company', 'AUTO');
    expect(demo.run.providerMode).toBe('DEMO');
    await worker.drain();
    expect((await statusOf(demo.id)).status).toBe('COMPLETED');
    expect(fake.count('/v1/search')).toBe(1); // no further live calls
  });

  it('treats a persistent 429 as exhausted credits and disables live mode', async () => {
    fake.scenario = 'quota';
    const { id } = await createAndRun('Quota Corp');
    await worker.drain();
    expect(await statusOf(id)).toMatchObject({
      status: 'FAILED',
      job: { errorMessage: expect.stringMatching(/quota appears to be exhausted/) },
    });
    const providerState = await prisma.providerState.findUniqueOrThrow({
      where: { provider: 'oxylabs' },
    });
    expect(providerState.autoDisabled).toBe(true);
  });

  it('stops at the daily request cap without sending further requests', async () => {
    // 39 of 40 daily requests already used: the search fits, the first scrape does not.
    await prisma.usageRecord.createMany({
      data: Array.from({ length: 39 }, () => ({
        provider: 'oxylabs',
        operation: 'SEARCH' as const,
        status: 'SUCCEEDED' as const,
      })),
    });
    const { id } = await createAndRun('Cap Corp reviews');
    await worker.drain();

    expect(fake.count('/v1/search')).toBe(1);
    expect(fake.count('/v1/scrape')).toBe(0);
    expect(await statusOf(id)).toMatchObject({
      status: 'FAILED',
      job: { errorMessage: expect.stringMatching(/daily limit/) },
    });
    expect(
      await prisma.usageRecord.count({ where: { investigationId: id, status: 'BLOCKED' } }),
    ).toBeGreaterThanOrEqual(1);

    // At the cap, new live runs are refused up front.
    await createAndRun('Cap Corp again', 'LIVE', 409);
  });

  it('never calls the provider for demo runs', async () => {
    const { id } = await createAndRun('Lumen 14 laptop review', 'DEMO');
    await worker.drain();
    expect((await statusOf(id)).status).toBe('COMPLETED');
    expect(fake.calls).toHaveLength(0);
    expect(await prisma.usageRecord.count()).toBe(0);
  });
});

describe('Live research kill switch (e2e)', () => {
  let app: INestApplication;
  let user: TestUser;
  let ws: string;
  const fetch = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>();

  beforeAll(async () => {
    app = await createTestApp({
      fetch,
      env: { OXYLABS_WEB_API_KEY: API_KEY, OXYLABS_LIVE_ENABLED: 'false' },
    });
    await app.get(ProviderStateService).reset();
    user = await makeUser('Switch');
    ws = await personalWorkspaceId(app, user);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('refuses live runs when the kill switch is off, even with credentials', async () => {
    const inv = await api(app)
      .post('/api/v1/investigations')
      .set(auth(user))
      .send({
        workspaceId: ws,
        title: 'Switch test',
        category: 'company',
        query: 'Acme Technologies',
      })
      .expect(201);
    const res = await api(app)
      .post(`/api/v1/investigations/${inv.body.id}/run`)
      .set(auth(user))
      .send({ providerMode: 'LIVE' })
      .expect(409);
    expect(res.body.message).toMatch(/switched off/);

    const health = (await api(app).get('/api/v1/health/providers').set(auth(user)).expect(200))
      .body;
    expect(health.live).toMatchObject({ configured: true, enabled: false, available: false });
    expect(fetch).not.toHaveBeenCalled();
  });
});
