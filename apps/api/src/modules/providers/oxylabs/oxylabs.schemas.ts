import { z } from 'zod';

/**
 * Oxylabs Web API response contracts, based on the official documentation
 * (https://developers.oxylabs.io/products/web-api, /search and /scrape references).
 * These types must never leave the Oxylabs adapter.
 *
 * Schemas validate only the fields Duewise relies on and tolerate additional fields.
 */

/** POST /v1/search request body. Unknown fields are rejected by Oxylabs with 400. */
export interface OxylabsSearchBody {
  query: string; // 1..2048 chars
  max_results?: number; // 1..20, default 10
  location?: string; // ISO 3166-1 alpha-2
}

/** POST /v1/scrape request body. */
export interface OxylabsScrapeBody {
  url: string;
  output?: Array<'markdown' | 'html' | 'json' | 'screenshot'>; // default ["html"]
  location?: string;
  run_js?: boolean; // default false
}

export const oxylabsSearchResponseSchema = z.object({
  state: z.string(),
  results: z.array(
    z.object({
      title: z.string().nullish(),
      outline: z.array(z.string()).nullish(),
      url: z.string(),
      metadata: z.object({ position: z.number().int() }).partial().nullish(),
    }),
  ),
  related_questions: z.array(z.unknown()).nullish(),
  related_searches: z.array(z.unknown()).nullish(),
  metadata: z
    .object({ timestamp: z.number().nullish(), request_id: z.string().nullish() })
    .nullish(),
});
export type OxylabsSearchResponse = z.infer<typeof oxylabsSearchResponseSchema>;

export const oxylabsScrapeResponseSchema = z.object({
  status: z.number().int().nullish(),
  results: z
    .array(
      z.object({
        markdown: z.string().nullish(),
        metadata: z
          .object({ url: z.string().nullish(), run_js: z.boolean().nullish() })
          .partial()
          .nullish(),
      }),
    )
    .min(1),
  metadata: z
    .object({ timestamp: z.number().nullish(), request_id: z.string().nullish() })
    .nullish(),
});
export type OxylabsScrapeResponse = z.infer<typeof oxylabsScrapeResponseSchema>;

/** RFC 9457 problem document returned by /v1/search on errors. */
export const oxylabsProblemSchema = z
  .object({
    status: z.number().nullish(),
    title: z.string().nullish(),
    detail: z.string().nullish(),
  })
  .passthrough();
