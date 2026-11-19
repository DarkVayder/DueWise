import { UsageOperation } from '@prisma/client';
import { UsageMeterService } from '../../usage/usage-meter.service';
import {
  ProviderCallContext,
  ProviderError,
  ResearchProvider,
  ScrapeRequest,
  ScrapeResult,
  SearchRequest,
  SearchResponse,
  SearchResult,
} from '../interfaces/research-provider';
import { OXYLABS, ProviderStateService } from '../provider-state.service';
import { OxylabsClient } from './oxylabs.client';
import { OxylabsScrapeBody, OxylabsSearchBody } from './oxylabs.schemas';

export interface OxylabsProviderConfig {
  searchTimeoutMs: number;
  scrapeTimeoutMs: number;
  renderTimeoutMs: number;
  maxAttempts: number;
  retryBaseMs: number;
  /** A 429 lasting longer than this is treated as an exhausted quota. */
  quota429WindowMs: number;
}

export type Sleep = (ms: number) => Promise<void>;
const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MAX_QUERY_CHARS = 2048; // documented /v1/search limit
const MAX_SEARCH_RESULTS = 20; // documented /v1/search limit

/**
 * Live research provider backed by the Oxylabs Web API.
 *
 * Every attempt is reserved with the usage meter before the request is sent. Retries follow the
 * documented guidance: 408, rate-limit 429 and 5xx with exponential backoff and jitter; never
 * 400/401/404. A 401 or a 429 that persists beyond the quota window disables live mode.
 */
export class OxylabsProvider implements ResearchProvider {
  readonly name = OXYLABS;
  readonly mode = 'LIVE' as const;

  constructor(
    private readonly client: OxylabsClient,
    private readonly meter: UsageMeterService,
    private readonly state: ProviderStateService,
    private readonly config: OxylabsProviderConfig,
    private readonly ctx: ProviderCallContext,
    private readonly sleep: Sleep = defaultSleep,
  ) {}

  async search(request: SearchRequest): Promise<SearchResult[]> {
    return (await this.searchDetailed(request)).results;
  }

  async searchDetailed(request: SearchRequest): Promise<SearchResponse> {
    const body: OxylabsSearchBody = {
      query: request.query.slice(0, MAX_QUERY_CHARS),
      max_results: Math.min(Math.max(1, request.maxResults), MAX_SEARCH_RESULTS),
      ...(request.location ? { location: request.location } : {}),
    };
    const res = await this.call(
      'SEARCH',
      (t) => this.client.search(body, t),
      this.config.searchTimeoutMs,
    );

    const results: SearchResult[] = [];
    res.results.forEach((r, index) => {
      if (!/^https?:\/\//i.test(r.url)) return;
      const outline = (r.outline ?? []).map((s) => s.trim()).filter(Boolean);
      results.push({
        title: r.title?.trim() || r.url,
        url: r.url,
        snippet: outline.length ? outline.join(' … ') : null,
        position: r.metadata?.position ?? index + 1,
      });
    });
    return { results, providerRequestId: res.metadata?.request_id ?? null };
  }

  async scrape(request: ScrapeRequest): Promise<ScrapeResult> {
    const renderJs = Boolean(request.renderJs);
    const body: OxylabsScrapeBody = {
      url: request.url,
      output: ['markdown'],
      ...(request.location ? { location: request.location } : {}),
      ...(renderJs ? { run_js: true } : {}),
    };
    const timeout = renderJs ? this.config.renderTimeoutMs : this.config.scrapeTimeoutMs;
    const res = await this.call('SCRAPE', (t) => this.client.scrape(body, t), timeout);
    const first = res.results[0];
    return {
      requestedUrl: request.url,
      finalUrl: first?.metadata?.url || request.url,
      markdown: first?.markdown ?? null,
      renderedJs: renderJs,
      providerRequestId: res.metadata?.request_id ?? null,
      retrievedAt: new Date(),
    };
  }

  private async call<T>(
    operation: UsageOperation,
    fn: (timeoutMs: number) => Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    let firstRateLimitAt: number | null = null;

    for (let attempt = 1; ; attempt++) {
      const availability = await this.state.liveAvailability();
      if (!availability.available) {
        const reason = availability.reason ?? 'Live research is unavailable.';
        await this.meter.recordBlocked(this.ctx, OXYLABS, operation, reason);
        throw new ProviderError('limit', reason);
      }

      const reservation = await this.meter.reserve(this.ctx, OXYLABS, operation);
      try {
        const result = await fn(timeoutMs);
        await this.meter.finalize(reservation, 'SUCCEEDED', 200);
        return result;
      } catch (err) {
        const error =
          err instanceof ProviderError
            ? err
            : new ProviderError('upstream', 'The research provider failed unexpectedly.');
        await this.meter.finalize(reservation, 'FAILED', error.httpStatus, error.kind);

        if (error.kind === 'auth') {
          await this.state.autoDisable(
            'The research provider rejected the API key. An administrator must update the credentials.',
          );
          throw error;
        }

        if (error.kind === 'rate_limited') {
          firstRateLimitAt ??= Date.now();
          if (Date.now() - firstRateLimitAt >= this.config.quota429WindowMs) {
            const reason =
              'The research provider quota appears to be exhausted. Live research has been disabled; demo mode is still available.';
            await this.state.autoDisable(reason);
            throw new ProviderError('quota', reason, 429);
          }
          // Keep backing off until the quota window has elapsed (rate limits are retryable).
          await this.sleep(this.backoff(attempt));
          continue;
        }

        if (!error.retryable || attempt >= this.config.maxAttempts) throw error;
        await this.sleep(this.backoff(attempt));
      }
    }
  }

  /** Exponential backoff with full jitter, capped at 10 s. */
  private backoff(attempt: number): number {
    const ceiling = Math.min(10_000, this.config.retryBaseMs * 2 ** (attempt - 1));
    return Math.round(ceiling / 2 + Math.random() * (ceiling / 2));
  }
}
