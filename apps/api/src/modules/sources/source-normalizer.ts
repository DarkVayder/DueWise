import { createHash } from 'node:crypto';
import { SearchResult } from '../providers/interfaces/research-provider';
import { normalizeUrl } from './url-normalizer';
import { checkUrl } from './url-safety';

/** Provider-neutral candidate source, ready to persist. */
export interface CandidateSource {
  title: string;
  url: string;
  normalizedUrl: string;
  domain: string;
  snippet: string | null;
  position: number | null;
}

const MAX_TITLE = 300;
const MAX_SNIPPET = 1_000;

/** Converts a search result to a candidate, or null when the URL is unusable or unsafe. */
export function toCandidate(result: SearchResult): CandidateSource | null {
  if (!checkUrl(result.url).ok) return null;
  const normalized = normalizeUrl(result.url);
  if (!normalized) return null;
  return {
    title: clean(result.title, MAX_TITLE) || normalized.domain,
    url: result.url,
    normalizedUrl: normalized.normalized,
    domain: normalized.domain,
    snippet: result.snippet ? clean(result.snippet, MAX_SNIPPET) : null,
    position: Number.isInteger(result.position) ? result.position : null,
  };
}

export interface PreparedContent {
  markdown: string;
  hash: string;
  length: number;
  truncated: boolean;
}

/**
 * Prepares untrusted page content for storage: strips NUL and other control characters
 * (except tab/newline), trims, truncates and hashes. Content is never executed or rendered here.
 */
export function prepareContent(markdown: string, maxChars: number): PreparedContent {
  // eslint-disable-next-line no-control-regex
  const cleaned = markdown.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  const truncated = cleaned.length > maxChars;
  const stored = truncated ? cleaned.slice(0, maxChars) : cleaned;
  return {
    markdown: stored,
    hash: createHash('sha256').update(cleaned).digest('hex'),
    length: cleaned.length,
    truncated,
  };
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]+/g;

function clean(text: string, max: number): string {
  return text.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
