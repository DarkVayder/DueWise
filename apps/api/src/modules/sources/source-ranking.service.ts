import { Injectable } from '@nestjs/common';
import type { SourceType } from '@duewise/shared';
import { SearchResult } from '../providers/interfaces/research-provider';
import { extractSubject } from '../research/query-generator.service';
import { CandidateSource, toCandidate } from './source-normalizer';

/**
 * Heuristic weight of a source type when ranking and when assessing evidence quality.
 * These are product judgements, not measurements, and are documented in the report methodology.
 */
export const SOURCE_TYPE_WEIGHT: Record<SourceType, number> = {
  registry: 0.9,
  government: 0.9,
  news: 0.7,
  subject_domain: 0.6,
  reviews: 0.6,
  marketplace: 0.55,
  other: 0.5,
  forum: 0.4,
};

/** Words too generic to identify a subject's website. */
const GENERIC_TOKENS = new Set(
  `ltd limited inc llc plc company group holdings technologies technology tech services service
  solutions global international africa nigeria laptop phone tablet camera scholarship fellowship
  programme program foundation apartment flat house property agency`
    .split(/\s+/)
    .filter(Boolean),
);

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'or', 'ne', 'go']);

/** Approximates the registrable domain (e.g. news.bbc.co.uk → bbc.co.uk). */
export function registrableDomain(host: string): string {
  const labels = host
    .toLowerCase()
    .replace(/^www\./, '')
    .split('.');
  if (labels.length <= 2) return labels.join('.');
  const tld = labels[labels.length - 1]!;
  const sld = labels[labels.length - 2]!;
  const take = tld.length === 2 && SECOND_LEVEL.has(sld) ? 3 : 2;
  return labels.slice(-take).join('.');
}

export function subjectTokens(subject: string): string[] {
  return subject
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !/^\d+$/.test(t));
}

/** Tokens that can identify the subject's own website (generic words removed). */
function distinctiveTokens(tokens: string[]): string[] {
  const distinctive = tokens.filter((t) => !GENERIC_TOKENS.has(t));
  return distinctive.length ? distinctive : tokens;
}

/** True when the domain's name carries most of the subject's distinctive words. */
export function domainNamesSubject(host: string, tokens: string[]): boolean {
  const words = distinctiveTokens(tokens);
  if (words.length === 0) return false;
  const label = registrableDomain(host).split('.')[0] ?? '';
  const hits = words.filter((w) => label.includes(w)).length;
  return hits >= Math.ceil(words.length / 2) && hits >= Math.min(2, words.length);
}

export function classifySource(
  candidate: Pick<CandidateSource, 'domain' | 'url' | 'title'>,
  tokens: string[],
): SourceType {
  const host = candidate.domain.toLowerCase();
  let path = '';
  try {
    path = new URL(candidate.url).pathname.toLowerCase();
  } catch {
    // keep empty
  }
  const title = candidate.title.toLowerCase();

  if (
    /(^|[.-])(registry|companies-?house|opencorporates|business-?registry|cac)([.-]|$)/.test(host)
  ) {
    return 'registry';
  }
  if (/(^|\.)gov(\.[a-z]{2})?$|\.gouv\.|(^|\.)go\.[a-z]{2}$|(^|\.)gob\.[a-z]{2}$/.test(host)) {
    return 'government';
  }
  if (domainNamesSubject(host, tokens)) return 'subject_domain';
  if (/review|trustpilot|glassdoor|yelp|ratings?\b/.test(host) || /\/reviews?(\/|$)/.test(path)) {
    return 'reviews';
  }
  if (
    /news|times|post|herald|journal|techcrunch|reuters|bbc|guardian/.test(host) ||
    /\/news\//.test(path)
  ) {
    return 'news';
  }
  if (
    /forum|reddit|quora|nairaland|facebook|twitter|(^|\.)x\.com$|linkedin|tiktok|instagram/.test(
      host,
    ) ||
    /\/forum\//.test(path)
  ) {
    return 'forum';
  }
  if (
    /shop|store|market|amazon|jumia|konga|ebay|aliexpress|mall/.test(host) ||
    /^\/p\//.test(path) ||
    /in stock|buy now/.test(title)
  ) {
    return 'marketplace';
  }
  return 'other';
}

export interface RankedCandidate extends CandidateSource {
  sourceType: SourceType;
  relevanceScore: number;
}

/**
 * Ranks search results by relevance to the subject, source type and search position, then picks
 * a diverse set (penalising repeated domains and types). Results are discovery material only:
 * nothing here judges whether a source is true.
 */
@Injectable()
export class SourceRankingService {
  rank(results: SearchResult[], question: string): RankedCandidate[] {
    const tokens = subjectTokens(extractSubject(question));
    const ranked: RankedCandidate[] = [];
    for (const result of results) {
      const candidate = toCandidate(result);
      if (!candidate) continue;
      const sourceType = classifySource(candidate, tokens);
      const haystack =
        `${candidate.title} ${candidate.snippet ?? ''} ${candidate.url}`.toLowerCase();
      const relevance = tokens.length
        ? tokens.filter((t) => haystack.includes(t)).length / tokens.length
        : 0.5;
      const position = candidate.position ?? 10;
      const positionScore = 1 / (1 + 0.2 * Math.max(0, position - 1));
      const score = 0.5 * relevance + 0.3 * SOURCE_TYPE_WEIGHT[sourceType] + 0.2 * positionScore;
      ranked.push({ ...candidate, sourceType, relevanceScore: round(score) });
    }
    return ranked.sort(
      (a, b) => b.relevanceScore - a.relevanceScore || (a.position ?? 99) - (b.position ?? 99),
    );
  }

  /**
   * Picks up to `limit` new candidates. `already` holds normalised URLs selected earlier in the
   * run; `chosen` lets diversity carry across queries.
   */
  select(
    results: SearchResult[],
    question: string,
    already: ReadonlySet<string>,
    limit: number,
    chosen: Array<Pick<RankedCandidate, 'domain' | 'sourceType'>> = [],
  ): RankedCandidate[] {
    const pool = this.rank(results, question).filter((c) => !already.has(c.normalizedUrl));
    const picked: RankedCandidate[] = [];
    const seenUrls = new Set<string>();
    const context = [...chosen];

    while (picked.length < limit && pool.length) {
      let bestIndex = -1;
      let bestScore = -Infinity;
      pool.forEach((c, i) => {
        if (seenUrls.has(c.normalizedUrl)) return;
        const sameDomain = context.some(
          (p) => registrableDomain(p.domain) === registrableDomain(c.domain),
        );
        const sameType = context.some((p) => p.sourceType === c.sourceType);
        const adjusted = c.relevanceScore - (sameDomain ? 0.3 : 0) - (sameType ? 0.1 : 0);
        if (adjusted > bestScore) {
          bestScore = adjusted;
          bestIndex = i;
        }
      });
      if (bestIndex < 0) break;
      const [next] = pool.splice(bestIndex, 1);
      if (!next || seenUrls.has(next.normalizedUrl)) continue;
      seenUrls.add(next.normalizedUrl);
      picked.push(next);
      context.push(next);
    }
    return picked;
  }
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
