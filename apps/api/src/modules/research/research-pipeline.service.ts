import { Inject, Injectable, Logger } from '@nestjs/common';
import { Investigation, Prisma, ResearchJob, Source } from '@prisma/client';
import { APP_ENV, AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ProviderError,
  ResearchProvider,
  SearchResult,
} from '../providers/interfaces/research-provider';
import { ProviderFactory } from '../providers/provider.factory';
import type { SourceType } from '@duewise/shared';
import { AnalysisService } from '../analysis/analysis.service';
import { CandidateSource, prepareContent } from '../sources/source-normalizer';
import {
  classifySource,
  RankedCandidate,
  SourceRankingService,
  subjectTokens,
} from '../sources/source-ranking.service';
import { normalizeUrl } from '../sources/url-normalizer';
import { checkUrl } from '../sources/url-safety';
import { extractSubject, PlannedQuery, QueryGeneratorService } from './query-generator.service';
import { isFatalProviderError, ResearchError } from './research.errors';

export type ProgressReporter = (progress: number, stage: string) => Promise<void>;

export interface PipelineResult {
  searches: number;
  discovered: number;
  retrieved: number;
  failed: number;
}

/**
 * Collects sources for an investigation and analyses them:
 *   plan queries → search → rank & select → retrieve pages → persist → extract & evaluate → report.
 *
 * Every step is persisted, so a retried job resumes instead of repeating provider calls:
 * searches already completed for the job are reused and retrieved sources are skipped.
 * Live results younger than RESEARCH_CACHE_TTL_HOURS are reused across investigations.
 */
@Injectable()
export class ResearchPipelineService {
  private readonly logger = new Logger(ResearchPipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ProviderFactory,
    private readonly queryGenerator: QueryGeneratorService,
    private readonly ranking: SourceRankingService,
    private readonly analysis: AnalysisService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  planQueries(investigation: Investigation): PlannedQuery[] {
    return this.queryGenerator.plan(investigation);
  }

  async run(
    job: ResearchJob,
    investigation: Investigation,
    report: ProgressReporter,
  ): Promise<PipelineResult> {
    const provider = this.providers.create(job.providerMode, {
      userId: job.requestedById,
      workspaceId: investigation.workspaceId,
      investigationId: investigation.id,
    });

    await report(5, 'planning');
    const queries = this.planQueries(investigation);

    // --- Search -----------------------------------------------------------------------
    const selected = new Set(
      (
        await this.prisma.source.findMany({
          where: { investigationId: investigation.id },
          select: { normalizedUrl: true },
        })
      ).map((s) => s.normalizedUrl),
    );

    if (investigation.subjectUrl) {
      await this.addSubjectUrl(investigation, job, selected);
    }

    const chosen: Array<Pick<RankedCandidate, 'domain' | 'sourceType'>> = [];
    let searchFailures = 0;
    let lastSearchError: unknown = null;
    for (const [index, planned] of queries.entries()) {
      await report(10 + Math.round((30 * index) / queries.length), 'searching');
      try {
        const { searchQueryId, results } = await this.search(provider, job, investigation, planned);
        const candidates = this.ranking.select(
          results,
          investigation.query,
          selected,
          this.env.RESEARCH_SOURCES_PER_QUERY,
          chosen,
        );
        await this.persistCandidates(investigation, job, searchQueryId, candidates);
        candidates.forEach((c) => {
          selected.add(c.normalizedUrl);
          chosen.push(c);
        });
      } catch (err) {
        if (isFatalProviderError(err)) throw err;
        searchFailures++;
        lastSearchError = err;
        this.logger.warn(`Search failed for investigation ${investigation.id}: ${describe(err)}`);
      }
    }
    if (searchFailures === queries.length && selected.size === 0) {
      throw ResearchError.from(lastSearchError ?? new ResearchError('Search failed.', true));
    }

    // --- Retrieve -----------------------------------------------------------------------
    await report(40, 'retrieving');
    const pending = await this.prisma.source.findMany({
      where: { investigationId: investigation.id, status: 'DISCOVERED' },
      orderBy: [{ searchPosition: 'asc' }, { createdAt: 'asc' }],
    });

    let done = 0;
    let fatal: unknown = null;
    await runPool(pending, this.env.RESEARCH_SCRAPE_CONCURRENCY, async (source) => {
      if (fatal) return;
      try {
        await this.retrieve(provider, investigation, source);
      } catch (err) {
        if (isFatalProviderError(err)) fatal = err;
      } finally {
        done++;
        await report(40 + Math.round((55 * done) / Math.max(1, pending.length)), 'retrieving');
      }
    });
    if (fatal) throw fatal;

    // --- Summarise ----------------------------------------------------------------------
    const counts = await this.prisma.source.groupBy({
      by: ['status'],
      where: { investigationId: investigation.id },
      _count: { _all: true },
    });
    const count = (status: string) => counts.find((c) => c.status === status)?._count._all ?? 0;
    const result: PipelineResult = {
      searches: queries.length,
      discovered: counts.reduce((n, c) => n + c._count._all, 0),
      retrieved: count('RETRIEVED'),
      failed: count('FAILED') + count('SKIPPED'),
    };

    if (result.discovered === 0) {
      throw new ResearchError(
        'No relevant sources were found for this investigation. Try rephrasing the question.',
        false,
      );
    }
    if (result.retrieved === 0) {
      throw new ResearchError(
        'Sources were found but none of them could be retrieved. Please try again later.',
        true,
      );
    }
    // --- Analyse ------------------------------------------------------------------------
    await report(96, 'analysing');
    await this.analysis.analyse(investigation.id);
    await report(99, 'finalising');
    return result;
  }

  // -------------------------------------------------------------------------------------

  private async search(
    provider: ResearchProvider,
    job: ResearchJob,
    investigation: Investigation,
    planned: PlannedQuery,
  ): Promise<{ searchQueryId: string; results: SearchResult[] }> {
    const location = planned.location ?? undefined;
    const base = {
      query: planned.query,
      location: planned.location,
      provider: provider.name,
      providerMode: provider.mode,
    };

    // Resume: this job already ran this search on an earlier attempt.
    const resumed = await this.prisma.searchQuery.findFirst({
      where: { ...base, jobId: job.id, status: 'SUCCEEDED' },
    });
    if (resumed) return { searchQueryId: resumed.id, results: parseResults(resumed.results) };

    // Reuse: identical live search performed recently (any investigation).
    if (provider.mode === 'LIVE' && this.env.RESEARCH_CACHE_TTL_HOURS > 0) {
      const cached = await this.prisma.searchQuery.findFirst({
        where: { ...base, status: 'SUCCEEDED', createdAt: { gte: this.cacheCutoff() } },
        orderBy: { createdAt: 'desc' },
      });
      if (cached) {
        const reused = await this.prisma.searchQuery.create({
          data: {
            ...base,
            investigationId: investigation.id,
            jobId: job.id,
            status: 'SUCCEEDED',
            resultCount: cached.resultCount,
            results: cached.results ?? Prisma.JsonNull,
            providerRequestId: cached.providerRequestId,
            reusedFromId: cached.id,
          },
        });
        return { searchQueryId: reused.id, results: parseResults(cached.results) };
      }
    }

    const record = await this.prisma.searchQuery.create({
      data: { ...base, investigationId: investigation.id, jobId: job.id, status: 'PENDING' },
    });
    try {
      const response = await provider.searchDetailed({
        query: planned.query,
        maxResults: this.env.RESEARCH_SEARCH_MAX_RESULTS,
        location,
      });
      await this.prisma.searchQuery.update({
        where: { id: record.id },
        data: {
          status: 'SUCCEEDED',
          resultCount: response.results.length,
          results: response.results as unknown as Prisma.InputJsonValue,
          providerRequestId: response.providerRequestId,
        },
      });
      return { searchQueryId: record.id, results: response.results };
    } catch (err) {
      await this.prisma.searchQuery.update({
        where: { id: record.id },
        data: { status: 'FAILED' },
      });
      throw err;
    }
  }

  private async addSubjectUrl(
    investigation: Investigation,
    job: ResearchJob,
    selected: Set<string>,
  ): Promise<void> {
    const url = investigation.subjectUrl;
    const normalized = url ? normalizeUrl(url) : null;
    if (!url || !normalized || selected.has(normalized.normalized) || !checkUrl(url).ok) return;
    const candidate: CandidateSource = {
      title: normalized.domain,
      url,
      normalizedUrl: normalized.normalized,
      domain: normalized.domain,
      snippet: null,
      position: 0,
    };
    const tokens = subjectTokens(extractSubject(investigation.query));
    await this.persistCandidates(investigation, job, null, [
      { ...candidate, sourceType: classifySource(candidate, tokens), relevanceScore: null },
    ]);
    selected.add(normalized.normalized);
  }

  private async persistCandidates(
    investigation: Investigation,
    job: ResearchJob,
    searchQueryId: string | null,
    candidates: Array<
      CandidateSource & { sourceType?: SourceType; relevanceScore?: number | null }
    >,
  ): Promise<void> {
    if (candidates.length === 0) return;
    await this.prisma.source.createMany({
      data: candidates.map((c) => ({
        investigationId: investigation.id,
        searchQueryId,
        title: c.title,
        url: c.url,
        normalizedUrl: c.normalizedUrl,
        domain: c.domain,
        snippet: c.snippet,
        searchPosition: c.position,
        sourceType: c.sourceType ?? 'other',
        relevanceScore: c.relevanceScore ?? null,
        providerMode: job.providerMode,
        status: 'DISCOVERED' as const,
      })),
      skipDuplicates: true,
    });
  }

  private async retrieve(
    provider: ResearchProvider,
    investigation: Investigation,
    source: Source,
  ): Promise<void> {
    // Reuse a recent live retrieval of the same page instead of paying for it again.
    if (provider.mode === 'LIVE' && this.env.RESEARCH_CACHE_TTL_HOURS > 0) {
      const cached = await this.prisma.source.findFirst({
        where: {
          normalizedUrl: source.normalizedUrl,
          providerMode: 'LIVE',
          status: 'RETRIEVED',
          reusedFromId: null,
          retrievedAt: { gte: this.cacheCutoff() },
          NOT: { id: source.id },
        },
        orderBy: { retrievedAt: 'desc' },
      });
      if (cached?.contentMarkdown) {
        await this.prisma.source.update({
          where: { id: source.id },
          data: {
            status: 'RETRIEVED',
            contentMarkdown: cached.contentMarkdown,
            contentHash: cached.contentHash,
            contentLength: cached.contentLength,
            contentTruncated: cached.contentTruncated,
            finalUrl: cached.finalUrl,
            retrievedAt: cached.retrievedAt,
            reusedFromId: cached.id,
            providerMetadata: cached.providerMetadata ?? Prisma.JsonNull,
          },
        });
        return;
      }
    }

    try {
      const location = investigation.region ?? undefined;
      let page = await provider.scrape({ url: source.url, location });
      const tooShort = (page.markdown?.trim().length ?? 0) < this.env.RESEARCH_MIN_CONTENT_CHARS;
      if (tooShort && provider.mode === 'LIVE' && this.env.OXYLABS_RENDER_FALLBACK) {
        // Plain retrieval returned little content: the page probably needs JavaScript.
        const rendered = await provider.scrape({ url: source.url, location, renderJs: true });
        if ((rendered.markdown?.length ?? 0) > (page.markdown?.length ?? 0)) page = rendered;
      }

      const finalCheck = checkUrl(page.finalUrl);
      if (!finalCheck.ok) {
        await this.markSource(
          source.id,
          'SKIPPED',
          'The page redirected to an address that is not allowed.',
        );
        return;
      }
      if (!page.markdown || !page.markdown.trim()) {
        await this.markSource(source.id, 'FAILED', 'The page had no readable content.');
        return;
      }

      const content = prepareContent(page.markdown, this.env.RESEARCH_MAX_CONTENT_CHARS);
      await this.prisma.source.update({
        where: { id: source.id },
        data: {
          status: 'RETRIEVED',
          contentMarkdown: content.markdown,
          contentHash: content.hash,
          contentLength: content.length,
          contentTruncated: content.truncated,
          finalUrl: page.finalUrl,
          retrievedAt: page.retrievedAt,
          failureReason: null,
          providerMetadata: {
            provider: provider.name,
            renderedJs: page.renderedJs,
            requestId: page.providerRequestId,
          },
        },
      });
    } catch (err) {
      const reason =
        err instanceof ProviderError ? err.message : 'The page could not be retrieved.';
      await this.markSource(source.id, 'FAILED', reason);
      if (isFatalProviderError(err)) throw err;
      this.logger.debug(`Retrieval failed for source ${source.id}: ${describe(err)}`);
    }
  }

  private async markSource(id: string, status: 'FAILED' | 'SKIPPED', reason: string) {
    await this.prisma.source.update({ where: { id }, data: { status, failureReason: reason } });
  }

  private cacheCutoff(): Date {
    return new Date(Date.now() - this.env.RESEARCH_CACHE_TTL_HOURS * 3_600_000);
  }
}

function parseResults(value: Prisma.JsonValue | null): SearchResult[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (r): r is SearchResult & Prisma.JsonObject =>
      typeof r === 'object' && r !== null && typeof (r as Record<string, unknown>).url === 'string',
  ) as unknown as SearchResult[];
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

/** Runs `fn` over items with at most `limit` in flight. */
async function runPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await fn(item);
    }
  });
  await Promise.all(workers);
}
