import { z } from 'zod';

const optionalSecret = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

/** "true"/"1"/"yes" → true. Anything else (including unset) → the default. */
const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === '' ? fallback : /^(true|1|yes)$/i.test(v)));

const int = (fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  SUPABASE_URL: z
    .string()
    .url('SUPABASE_URL must be a URL')
    .transform((v) => v.replace(/\/+$/, '')),
  SUPABASE_JWT_SECRET: optionalSecret,
  SUPABASE_JWT_AUDIENCE: z.string().default('authenticated'),

  // --- Oxylabs Web API (live research). Backend only; never exposed to the browser. ---
  OXYLABS_WEB_API_KEY: optionalSecret,
  OXYLABS_BASE_URL: z
    .string()
    .url()
    .default('https://webapi.oxylabs.io')
    .transform((v) => v.replace(/\/+$/, '')),
  /** Global kill switch. Live requests are impossible unless this is true. */
  OXYLABS_LIVE_ENABLED: bool(false),
  /** Hard cap on live provider requests over the lifetime of the deployment. */
  OXYLABS_MAX_REQUESTS_TOTAL: int(300),
  /** Cap on live provider requests per UTC day across all users. */
  OXYLABS_MAX_REQUESTS_PER_DAY: int(60),
  OXYLABS_SEARCH_TIMEOUT_MS: int(30_000, 1_000),
  OXYLABS_SCRAPE_TIMEOUT_MS: int(60_000, 1_000),
  /** JavaScript rendering is slow; Oxylabs recommends at least 150 s. */
  OXYLABS_RENDER_TIMEOUT_MS: int(150_000, 1_000),
  /** Attempts per provider call for retryable failures (408, rate-limit 429, 5xx). */
  OXYLABS_MAX_ATTEMPTS: int(3, 1, 5),
  /** Base delay for exponential backoff between attempts. */
  OXYLABS_RETRY_BASE_MS: int(1_000, 0),
  /** A 429 that persists longer than this is treated as an exhausted quota. */
  OXYLABS_QUOTA_429_WINDOW_MS: int(30_000, 0),
  /** Use JavaScript rendering when plain retrieval returns little or no content. */
  OXYLABS_RENDER_FALLBACK: bool(true),

  // --- Research engine ---
  RESEARCH_WORKER_ENABLED: bool(true),
  RESEARCH_WORKER_POLL_MS: int(2_000, 100),
  RESEARCH_WORKER_CONCURRENCY: int(1, 1, 10),
  /** Jobs locked longer than this are considered abandoned and recovered. */
  RESEARCH_JOB_STALE_MS: int(15 * 60_000, 10_000),
  RESEARCH_JOB_MAX_ATTEMPTS: int(3, 1, 10),
  /** Searches per run (each search plus its scrapes costs live credits). */
  RESEARCH_MAX_QUERIES: int(3, 1, 5),
  RESEARCH_SEARCH_MAX_RESULTS: int(5, 1, 20),
  RESEARCH_SOURCES_PER_QUERY: int(3, 1, 10),
  RESEARCH_SCRAPE_CONCURRENCY: int(2, 1, 5),
  /** Live results younger than this are reused instead of calling the provider again. */
  RESEARCH_CACHE_TTL_HOURS: int(72, 0),
  /** Stored page content is truncated beyond this many characters. */
  RESEARCH_MAX_CONTENT_CHARS: int(500_000, 1_000),
  /** Content shorter than this triggers the JavaScript-rendering fallback. */
  RESEARCH_MIN_CONTENT_CHARS: int(200, 0),

  // --- Abuse and credit protection ---
  INVESTIGATION_CREATE_LIMIT_PER_HOUR: int(30, 1),
  INVESTIGATION_RUN_LIMIT_PER_HOUR: int(20, 1),
  LIVE_RUNS_PER_USER_PER_DAY: int(5, 0),
});

export type AppEnv = z.infer<typeof envSchema>;

/** Validates process environment once at startup. Fails fast with a readable message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
  }
  return parsed.data;
}

export const APP_ENV = Symbol('APP_ENV');
