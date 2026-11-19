import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { DemoDatasetSummary } from '@duewise/shared';
import { normalizeUrl } from '../../sources/url-normalizer';

const datasetSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  category: z.string(),
  provenance: z.enum(['synthetic', 'captured']),
  notice: z.string(),
  capturedAt: z.string().nullable(),
  sampleQuery: z.string(),
  keywords: z.array(z.string().min(3)).min(1),
  searches: z
    .array(
      z.object({
        query: z.string(),
        location: z.string().nullable(),
        results: z.array(
          z.object({
            title: z.string(),
            url: z.string().url(),
            snippet: z.string().nullable(),
            position: z.number().int().positive(),
          }),
        ),
      }),
    )
    .min(1),
  pages: z.array(
    z.object({
      url: z.string().url(),
      finalUrl: z.string().url().optional(),
      markdown: z.string(),
    }),
  ),
});

export type DemoDataset = z.infer<typeof datasetSchema>;
export type DemoPage = DemoDataset['pages'][number];

export const DEFAULT_DATASET_DIR = join(__dirname, 'datasets');

/** Lower-case, strip punctuation and collapse whitespace for phrase matching. */
export function normalizeText(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

/**
 * Loads the pre-collected demo datasets that power DEMO mode.
 *
 * Datasets are JSON files in `datasets/`. "synthetic" datasets describe fictional subjects on
 * reserved `.example` domains; "captured" datasets are recorded from real live runs with
 * `npm run demo:capture`. Demo data never claims to be live data: every record produced from it
 * is stored with providerMode = DEMO.
 */
@Injectable()
export class DemoDatasetService {
  private readonly logger = new Logger(DemoDatasetService.name);
  private readonly datasets: DemoDataset[];
  private readonly pages = new Map<string, DemoPage>();

  constructor(dir: string = DEFAULT_DATASET_DIR) {
    this.datasets = DemoDatasetService.load(dir);
    for (const dataset of this.datasets) {
      for (const page of dataset.pages) {
        const key = normalizeUrl(page.url)?.normalized;
        if (key) this.pages.set(key, page);
      }
    }
    this.logger.log(`Loaded ${this.datasets.length} demo dataset(s)`);
  }

  static load(dir: string): DemoDataset[] {
    let files: string[];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    } catch {
      return [];
    }
    return files.sort().map((file) => {
      const parsed = datasetSchema.safeParse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
      if (!parsed.success) {
        throw new Error(`Invalid demo dataset ${file}: ${parsed.error.issues[0]?.message}`);
      }
      return parsed.data;
    });
  }

  list(): DemoDatasetSummary[] {
    return this.datasets.map((d) => ({
      id: d.id,
      title: d.title,
      category: d.category,
      provenance: d.provenance,
      sampleQuery: d.sampleQuery,
    }));
  }

  /** Finds the dataset whose keyword phrases appear in the text (longest phrase wins). */
  match(text: string): DemoDataset | null {
    const haystack = normalizeText(text);
    let best: { dataset: DemoDataset; score: number } | null = null;
    for (const dataset of this.datasets) {
      for (const keyword of dataset.keywords) {
        const phrase = normalizeText(keyword);
        if (haystack.includes(phrase) && (!best || phrase.length > best.score)) {
          best = { dataset, score: phrase.length };
        }
      }
    }
    return best?.dataset ?? null;
  }

  page(url: string): DemoPage | null {
    const key = normalizeUrl(url)?.normalized;
    return key ? (this.pages.get(key) ?? null) : null;
  }
}
