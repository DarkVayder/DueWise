import { UsageMeterService } from '../../usage/usage-meter.service';
import { ProviderError } from '../interfaces/research-provider';
import { ProviderStateService } from '../provider-state.service';
import { FetchLike, OxylabsClient } from './oxylabs.client';
import { jsonResponse, SCRAPE_OK, SEARCH_OK } from './oxylabs.client.spec';
import { OxylabsProvider, OxylabsProviderConfig } from './oxylabs.provider';

const ctx = {
  userId: '00000000-0000-4000-8000-000000000001',
  workspaceId: '00000000-0000-4000-8000-000000000002',
  investigationId: '00000000-0000-4000-8000-000000000003',
};

const config: OxylabsProviderConfig = {
  searchTimeoutMs: 1_000,
  scrapeTimeoutMs: 1_000,
  renderTimeoutMs: 1_000,
  maxAttempts: 3,
  retryBaseMs: 0,
  quota429WindowMs: 0,
};

function setup(responses: Array<() => Response>, available = true) {
  const bodies: unknown[] = [];
  let i = 0;
  const fetch: FetchLike = async (_url, init) => {
    bodies.push(JSON.parse(String(init.body)));
    const next = responses[Math.min(i++, responses.length - 1)];
    return next!();
  };
  const usage: Array<{ status: string; httpStatus: number | null }> = [];
  const meter = {
    reserve: jest.fn(async () => `r${usage.push({ status: 'RESERVED', httpStatus: null }) - 1}`),
    finalize: jest.fn(async (id: string, status: string, httpStatus: number | null) => {
      usage[Number(id.slice(1))] = { status, httpStatus };
    }),
    recordBlocked: jest.fn(async () => undefined),
  } as unknown as UsageMeterService;
  const state = {
    liveAvailability: jest.fn(async () =>
      available ? { available: true, reason: null } : { available: false, reason: 'Switched off.' },
    ),
    autoDisable: jest.fn(async () => undefined),
  } as unknown as ProviderStateService;
  const client = new OxylabsClient({ baseUrl: 'https://webapi.test', apiKey: 'k', fetch });
  const sleep = jest.fn(async () => undefined);
  const provider = new OxylabsProvider(client, meter, state, config, ctx, sleep);
  return { provider, bodies, usage, meter, state, sleep };
}

describe('OxylabsProvider', () => {
  it('maps search results into the provider-neutral shape', async () => {
    const { provider, bodies, usage } = setup([() => jsonResponse(200, SEARCH_OK)]);
    const res = await provider.searchDetailed({ query: 'Acme', maxResults: 50, location: 'NG' });
    expect(res).toEqual({
      results: [
        {
          title: 'Acme Technologies - About',
          url: 'https://acme.example/about',
          snippet: 'Acme was founded in 2015 … and is based in Lagos',
          position: 1,
        },
      ],
      providerRequestId: '7310012345678901234',
    });
    // max_results is clamped to the documented maximum of 20.
    expect(bodies[0]).toEqual({ query: 'Acme', max_results: 20, location: 'NG' });
    expect(usage).toEqual([{ status: 'SUCCEEDED', httpStatus: 200 }]);
  });

  it('omits location for global research and requests markdown when scraping', async () => {
    const { provider, bodies } = setup([() => jsonResponse(200, SCRAPE_OK)]);
    const page = await provider.scrape({ url: 'https://acme.example/about' });
    expect(bodies[0]).toEqual({ url: 'https://acme.example/about', output: ['markdown'] });
    expect(page.finalUrl).toBe('https://acme.example/about-us');
    expect(page.renderedJs).toBe(false);
  });

  it('enables run_js only when asked', async () => {
    const { provider, bodies } = setup([() => jsonResponse(200, SCRAPE_OK)]);
    await provider.scrape({ url: 'https://acme.example/', renderJs: true });
    expect(bodies[0]).toMatchObject({ run_js: true });
  });

  it('retries transient failures and meters every attempt', async () => {
    const { provider, usage, sleep } = setup([
      () => jsonResponse(503),
      () => jsonResponse(408),
      () => jsonResponse(200, SEARCH_OK),
    ]);
    await provider.search({ query: 'Acme', maxResults: 5 });
    expect(usage.map((u) => u.status)).toEqual(['FAILED', 'FAILED', 'SUCCEEDED']);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('gives up after maxAttempts', async () => {
    const { provider, usage } = setup([() => jsonResponse(500)]);
    await expect(provider.search({ query: 'Acme', maxResults: 5 })).rejects.toMatchObject({
      kind: 'upstream',
    });
    expect(usage).toHaveLength(3);
  });

  it('does not retry client errors', async () => {
    const { provider, usage } = setup([() => jsonResponse(400, { title: 'VALIDATION_ERROR' })]);
    await expect(provider.search({ query: 'Acme', maxResults: 5 })).rejects.toMatchObject({
      kind: 'bad_request',
    });
    expect(usage).toHaveLength(1);
  });

  it('disables live mode on authentication failure', async () => {
    const { provider, state, usage } = setup([() => jsonResponse(401)]);
    await expect(provider.search({ query: 'Acme', maxResults: 5 })).rejects.toMatchObject({
      kind: 'auth',
    });
    expect(state.autoDisable).toHaveBeenCalledWith(expect.stringMatching(/rejected the API key/));
    expect(usage).toHaveLength(1);
  });

  it('treats a persistent 429 as an exhausted quota and disables live mode', async () => {
    const { provider, state } = setup([() => jsonResponse(429)]);
    const err = await provider.search({ query: 'Acme', maxResults: 5 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ kind: 'quota', httpStatus: 429 });
    expect(state.autoDisable).toHaveBeenCalledWith(expect.stringMatching(/quota/));
  });

  it('never sends a request when live mode is unavailable', async () => {
    const { provider, bodies, meter } = setup([() => jsonResponse(200, SEARCH_OK)], false);
    await expect(provider.search({ query: 'Acme', maxResults: 5 })).rejects.toMatchObject({
      kind: 'limit',
    });
    expect(bodies).toHaveLength(0);
    expect(meter.recordBlocked).toHaveBeenCalled();
    expect(meter.reserve).not.toHaveBeenCalled();
  });

  it('propagates usage-limit refusals without sending a request', async () => {
    const { provider, bodies, meter } = setup([() => jsonResponse(200, SEARCH_OK)]);
    (meter.reserve as jest.Mock).mockRejectedValueOnce(
      new ProviderError('limit', 'Daily limit reached.'),
    );
    await expect(provider.search({ query: 'Acme', maxResults: 5 })).rejects.toMatchObject({
      kind: 'limit',
    });
    expect(bodies).toHaveLength(0);
  });
});
