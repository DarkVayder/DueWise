import {
  ProviderError,
  ResearchProvider,
  ScrapeRequest,
  ScrapeResult,
  SearchRequest,
  SearchResponse,
  SearchResult,
} from '../interfaces/research-provider';
import { DemoDatasetService, normalizeText } from './demo-datasets.service';

export const DEMO = 'demo';

/** Serves pre-collected datasets through the same interface as the live provider. */
export class DemoProvider implements ResearchProvider {
  readonly name = DEMO;
  readonly mode = 'DEMO' as const;

  constructor(private readonly datasets: DemoDatasetService) {}

  async search(request: SearchRequest): Promise<SearchResult[]> {
    return (await this.searchDetailed(request)).results;
  }

  async searchDetailed(request: SearchRequest): Promise<SearchResponse> {
    const dataset = this.datasets.match(request.query);
    if (!dataset) return { results: [], providerRequestId: null };

    // Pick the recorded search that shares the most words with the request.
    const words = new Set(normalizeText(request.query).trim().split(' '));
    const scored = dataset.searches.map((s) => ({
      search: s,
      score: normalizeText(s.query)
        .trim()
        .split(' ')
        .filter((w) => words.has(w)).length,
    }));
    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0]?.search;

    const results = (chosen?.results ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .slice(0, request.maxResults)
      .map((r) => ({ ...r }));
    return { results, providerRequestId: `demo:${dataset.id}` };
  }

  async scrape(request: ScrapeRequest): Promise<ScrapeResult> {
    const page = this.datasets.page(request.url);
    if (!page) {
      throw new ProviderError('not_found', 'This page is not part of the demo dataset.', 404);
    }
    return {
      requestedUrl: request.url,
      finalUrl: page.finalUrl ?? page.url,
      markdown: page.markdown,
      renderedJs: false,
      providerRequestId: null,
      retrievedAt: new Date(),
    };
  }
}
