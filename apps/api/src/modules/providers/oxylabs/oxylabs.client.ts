import { z } from 'zod';
import { ProviderError } from '../interfaces/research-provider';
import {
  OxylabsScrapeBody,
  OxylabsScrapeResponse,
  oxylabsScrapeResponseSchema,
  OxylabsSearchBody,
  OxylabsSearchResponse,
  oxylabsSearchResponseSchema,
  oxylabsProblemSchema,
} from './oxylabs.schemas';

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface OxylabsClientOptions {
  baseUrl: string;
  apiKey: string;
  fetch?: FetchLike;
}

/**
 * Thin, single-attempt HTTP client for the Oxylabs Web API.
 * Retries, metering and limits are handled by `OxylabsProvider`.
 */
export class OxylabsClient {
  private readonly fetchImpl: FetchLike;

  constructor(private readonly options: OxylabsClientOptions) {
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  }

  search(body: OxylabsSearchBody, timeoutMs: number): Promise<OxylabsSearchResponse> {
    return this.post('/v1/search', body, timeoutMs, oxylabsSearchResponseSchema);
  }

  async scrape(body: OxylabsScrapeBody, timeoutMs: number): Promise<OxylabsScrapeResponse> {
    const response = await this.post('/v1/scrape', body, timeoutMs, oxylabsScrapeResponseSchema);
    const targetStatus = response.status ?? 200;
    if (targetStatus >= 400) {
      throw new ProviderError(
        targetStatus === 404 || targetStatus === 410 ? 'not_found' : 'upstream',
        `The page could not be retrieved (target responded with ${targetStatus}).`,
        targetStatus,
      );
    }
    return response;
  }

  private async post<T>(
    path: string,
    body: object,
    timeoutMs: number,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.options.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error',
      });
    } catch {
      if (controller.signal.aborted) {
        throw new ProviderError(
          'timeout',
          `The research provider did not respond within ${Math.round(timeoutMs / 1000)} s.`,
        );
      }
      throw new ProviderError('network', 'The research provider could not be reached.');
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) throw await this.toError(res);

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new ProviderError(
        'invalid_response',
        'The research provider returned malformed data.',
        res.status,
      );
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new ProviderError(
        'invalid_response',
        'The research provider returned an unexpected response.',
        res.status,
      );
    }
    return parsed.data;
  }

  private async toError(res: Response): Promise<ProviderError> {
    const status = res.status;
    let title: string | null = null;
    try {
      const problem = oxylabsProblemSchema.safeParse(await res.json());
      if (problem.success) title = problem.data.title ?? null;
    } catch {
      // Body is optional (401 has none).
    }

    if (status === 401 || status === 403) {
      return new ProviderError(
        'auth',
        'The research provider rejected the configured credentials.',
        status,
      );
    }
    if (status === 400) {
      return new ProviderError(
        'bad_request',
        `The research provider rejected the request${title ? ` (${title})` : ''}.`,
        status,
      );
    }
    if (status === 404)
      return new ProviderError(
        'not_found',
        'The research provider endpoint was not found.',
        status,
      );
    if (status === 408)
      return new ProviderError(
        'timeout',
        'The research provider timed out retrieving the page.',
        status,
      );
    if (status === 429)
      return new ProviderError(
        'rate_limited',
        'The research provider is rate limiting requests.',
        status,
      );
    if (status >= 500) {
      return new ProviderError(
        'upstream',
        title === 'REQUEST_FAILED_AFTER_TOO_MANY_RETRIES'
          ? 'The target could not be retrieved by the research provider.'
          : 'The research provider is temporarily unavailable.',
        status,
      );
    }
    return new ProviderError(
      'upstream',
      `The research provider returned status ${status}.`,
      status,
    );
  }
}
