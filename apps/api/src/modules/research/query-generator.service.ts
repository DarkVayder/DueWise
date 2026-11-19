import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV, AppEnv } from '../../config/env';

export interface QueryPlanInput {
  category: string;
  query: string;
  region: string | null;
}

export interface PlannedQuery {
  query: string;
  location: string | null;
  /** Template that produced this query, for traceability. */
  template: string;
}

/**
 * Words that express the user's intent rather than naming the subject. Removing them turns
 * "Is Northwind Analytics legit?" into the subject "Northwind Analytics".
 */
const INTENT_WORDS = new Set(
  `a an the of for to in on at by and or is was were are be been does did do should would could can
  i me my we our you your it its this that these those really actually legit legitimate real fake
  scam scams fraud fraudulent safe trustworthy reliable genuine review reviews rating ratings
  complaint complaints about check verify verified worth good bad any how what when where who why
  which founded established incorporated price prices cost costs specs specifications battery life
  application apply fee fees join buy rent hire use using news official website site registration
  registered company business deadline requirements than vs versus compare comparison`
    .split(/\s+/)
    .filter(Boolean),
);

const YEAR = /^(1[89]\d{2}|20\d{2})$/;

/** Extracts the subject from a free-text question. Falls back to the whole question. */
export function extractSubject(query: string): string {
  const words = query
    .replace(/[?!.,;:"“”()[\]{}]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const kept = words.filter((w) => !INTENT_WORDS.has(w.toLowerCase()) && !YEAR.test(w));
  const subject = kept.join(' ').trim();
  return subject.length >= 2 ? subject : query.trim();
}

/** Category-specific search templates. `{q}` = the user's question, `{s}` = extracted subject. */
export const QUERY_TEMPLATES: Record<string, string[]> = {
  company: ['{q}', '{s} company registration', '{s} reviews', '{s} news', '{s} scam complaints'],
  product: ['{q}', '{s} review', '{s} price', '{s} specifications'],
  property: ['{q}', '{s} reviews', '{s} agent', '{s} scam'],
  opportunity: ['{q}', '{s} official website', '{s} scam fee', '{s} requirements deadline'],
  service: ['{q}', '{s} reviews', '{s} complaints', '{s} registration'],
  general: ['{q}', '{s}'],
};

/**
 * Deterministic query planning. Generates focused searches from category templates and keeps
 * the user's own question first. The number of queries is capped (each costs live credits).
 */
@Injectable()
export class QueryGeneratorService {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  plan(input: QueryPlanInput): PlannedQuery[] {
    return planQueries(input, this.env.RESEARCH_MAX_QUERIES);
  }
}

export function planQueries(input: QueryPlanInput, maxQueries: number): PlannedQuery[] {
  const subject = extractSubject(input.query);
  const templates = QUERY_TEMPLATES[input.category] ?? QUERY_TEMPLATES.general!;
  const seen = new Set<string>();
  const planned: PlannedQuery[] = [];
  for (const template of templates) {
    const query = template
      .replace('{q}', input.query.trim())
      .replace('{s}', subject)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);
    const key = query.toLowerCase();
    if (!query || seen.has(key)) continue;
    seen.add(key);
    planned.push({ query, location: input.region, template });
    if (planned.length >= maxQueries) break;
  }
  return planned;
}
