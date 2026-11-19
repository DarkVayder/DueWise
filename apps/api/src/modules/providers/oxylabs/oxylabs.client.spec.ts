import { ProviderError } from '../interfaces/research-provider';
import { FetchLike, OxylabsClient } from './oxylabs.client';

/** Responses shaped like the documented Oxylabs Web API examples. */
export const SEARCH_OK = {
  state: 'done',
  results: [
    {
      title: 'Acme Technologies - About',
      outline: ['Acme was founded in 2015', 'and is based in Lagos'],
      url: 'https://acme.example/about',
      metadata: { position: 1 },
    },
  ],
  related_questions: [],
  related_searches: [{ query: 'acme reviews' }],
  params: { query: 'Acme', max_results: 5, location: 'NG' },
  metadata: { timestamp: 1763372800, request_id: '7310012345678901234' },
};

export const SCRAPE_OK = {
  status: 200,
  results: [
    {
      markdown: '# About Acme\n\nFounded in 2015.',
      html: null,
      json: null,
      screenshot: null,
      metadata: { page: 1, run_js: false, url: 'https://acme.example/about-us' },
    },
  ],
  params: { url: 'https://acme.example/about', output: ['markdown'] },
  metadata: { timestamp: 1763372801, request_id: '7310012345678901235' },
};

export function jsonResponse(status: number, body?: unknown, contentType = 'application/json') {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': contentType },
  });
}

describe('OxylabsClient', () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const make = (respond: () => Response | Promise<Response>) => {
    calls.length = 0;
    const fetch: FetchLike = async (url, init) => {
      calls.push({ url, init });
      return respond();
    };
    return new OxylabsClient({ baseUrl: 'https://webapi.test', apiKey: 'test-key', fetch });
  };

  it('sends documented search requests with bearer auth and parses the response', async () => {
    const client = make(() => jsonResponse(200, SEARCH_OK));
    const res = await client.search({ query: 'Acme', max_results: 5, location: 'NG' }, 5_000);

    expect(calls[0]?.url).toBe('https://webapi.test/v1/search');
    expect(calls[0]?.init.method).toBe('POST');
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer test-key',
    );
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      query: 'Acme',
      max_results: 5,
      location: 'NG',
    });
    expect(res.results[0]?.url).toBe('https://acme.example/about');
    expect(res.metadata?.request_id).toBe('7310012345678901234');
  });

  it('parses scrape markdown and the post-redirect URL', async () => {
    const client = make(() => jsonResponse(200, SCRAPE_OK));
    const res = await client.scrape(
      { url: 'https://acme.example/about', output: ['markdown'] },
      5_000,
    );
    expect(res.results[0]?.markdown).toContain('Founded in 2015');
    expect(res.results[0]?.metadata?.url).toBe('https://acme.example/about-us');
  });

  it.each([
    [401, undefined, 'auth', false],
    [400, { status: 400, title: 'VALIDATION_ERROR', errors: [] }, 'bad_request', false],
    [404, undefined, 'not_found', false],
    [408, undefined, 'timeout', true],
    [429, undefined, 'rate_limited', true],
    [
      500,
      { status: 500, state: 'faulted', title: 'REQUEST_FAILED_AFTER_TOO_MANY_RETRIES' },
      'upstream',
      true,
    ],
    [503, undefined, 'upstream', true],
  ])('maps HTTP %s to %s (retryable=%s)', async (status, body, kind, retryable) => {
    const client = make(() => jsonResponse(status, body, 'application/problem+json'));
    const err = await client.search({ query: 'Acme' }, 5_000).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ kind, retryable, httpStatus: status });
    expect((err as Error).message).not.toContain('test-key');
  });

  it('treats a target-level failure inside a 200 scrape response as an error', async () => {
    const client = make(() => jsonResponse(200, { ...SCRAPE_OK, status: 404 }));
    await expect(client.scrape({ url: 'https://acme.example/x' }, 5_000)).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('rejects responses that do not match the documented schema', async () => {
    const client = make(() => jsonResponse(200, { unexpected: true }));
    await expect(client.search({ query: 'Acme' }, 5_000)).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('times out slow requests', async () => {
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    const client = new OxylabsClient({ baseUrl: 'https://webapi.test', apiKey: 'k', fetch });
    await expect(client.search({ query: 'Acme' }, 20)).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('reports network failures without leaking details', async () => {
    const client = make(() => {
      throw new Error('getaddrinfo ENOTFOUND webapi.test with secret');
    });
    const err = (await client
      .search({ query: 'Acme' }, 5_000)
      .catch((e: unknown) => e)) as ProviderError;
    expect(err.kind).toBe('network');
    expect(err.message).not.toMatch(/secret|ENOTFOUND/);
  });
});
