import type { ProviderMode } from '@duewise/shared';

/**
 * Provider-neutral research contracts. Nothing outside a provider adapter may depend on
 * provider-specific request or response shapes.
 */

export interface SearchRequest {
  query: string;
  maxResults: number;
  /** ISO 3166-1 alpha-2 country code. Omit for global research. */
  location?: string;
}

export interface SearchResult {
  title: string;
  url: string;
  /** Discovery snippet. Not sufficient evidence on its own. */
  snippet: string | null;
  /** 1-based rank as returned by the provider. */
  position: number;
}

export interface SearchResponse {
  results: SearchResult[];
  providerRequestId: string | null;
}

export interface ScrapeRequest {
  url: string;
  /** Headless JavaScript rendering. Slower and more expensive; use only as a fallback. */
  renderJs?: boolean;
  location?: string;
}

export interface ScrapeResult {
  requestedUrl: string;
  /** URL after redirects, as reported by the provider. */
  finalUrl: string;
  markdown: string | null;
  renderedJs: boolean;
  providerRequestId: string | null;
  retrievedAt: Date;
}

/**
 * Contract shared by live and demo providers. `search` returns the result list required by the
 * product spec; `searchDetailed` additionally exposes provider request ids for provenance.
 */
export interface ResearchProvider {
  readonly name: string;
  readonly mode: ProviderMode;
  search(request: SearchRequest): Promise<SearchResult[]>;
  searchDetailed(request: SearchRequest): Promise<SearchResponse>;
  scrape(request: ScrapeRequest): Promise<ScrapeResult>;
}

/** Who a provider call is made for. Used for usage accounting and limits. */
export interface ProviderCallContext {
  userId: string;
  workspaceId: string;
  investigationId: string;
}

export type ProviderErrorKind =
  /** Credentials missing, invalid or revoked. Disables live mode. */
  | 'auth'
  /** Account quota or credits exhausted. Disables live mode. */
  | 'quota'
  /** Local usage limit or kill switch prevented the call. No request was sent. */
  | 'limit'
  | 'rate_limited'
  | 'timeout'
  | 'upstream'
  | 'bad_request'
  | 'not_found'
  | 'invalid_response'
  | 'network';

const RETRYABLE: ReadonlySet<ProviderErrorKind> = new Set([
  'rate_limited',
  'timeout',
  'upstream',
  'network',
]);

/**
 * Normalised provider failure. `message` is safe to show to users: it never contains
 * credentials, raw response bodies or stack traces.
 */
export class ProviderError extends Error {
  readonly retryable: boolean;

  constructor(
    readonly kind: ProviderErrorKind,
    message: string,
    readonly httpStatus: number | null = null,
  ) {
    super(message);
    this.name = 'ProviderError';
    this.retryable = RETRYABLE.has(kind);
  }
}
