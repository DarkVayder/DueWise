import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProviderError } from '../interfaces/research-provider';
import { DemoDatasetService } from './demo-datasets.service';
import { DemoProvider } from './demo.provider';

describe('DemoDatasetService (bundled datasets)', () => {
  const datasets = new DemoDatasetService();

  it('loads and validates every bundled dataset', () => {
    const list = datasets.list();
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const d of list) {
      expect(d.provenance).toBe('synthetic');
      expect(datasets.match(d.sampleQuery)?.id).toBe(d.id);
    }
  });

  it('only uses reserved .example domains in synthetic data', () => {
    const files = DemoDatasetService.load(join(__dirname, 'datasets')).filter(
      (d) => d.provenance === 'synthetic',
    );
    for (const d of files) {
      const urls = [
        ...d.searches.flatMap((s) => s.results.map((r) => r.url)),
        ...d.pages.map((p) => p.url),
      ];
      for (const url of urls) expect(new URL(url).hostname.endsWith('.example')).toBe(true);
    }
  });

  it('matches whole phrases, case- and punctuation-insensitively', () => {
    expect(datasets.match('Is NORTHWIND-Analytics legit?')?.id).toBe('northwind-analytics');
    expect(datasets.match('northwindanalytics')).toBeNull();
    expect(datasets.match('something unrelated')).toBeNull();
  });
});

describe('DemoProvider', () => {
  const provider = new DemoProvider(new DemoDatasetService());

  it('returns recorded search results in rank order, limited to maxResults', async () => {
    const results = await provider.search({ query: 'Northwind Analytics reviews', maxResults: 2 });
    expect(results.map((r) => r.position)).toEqual([1, 2]);
    expect(results[0]?.url).toBe('https://northwind-analytics.example/about');
  });

  it('returns no results for subjects without a dataset', async () => {
    expect(await provider.search({ query: 'Unknown Corp', maxResults: 5 })).toEqual([]);
  });

  it('serves recorded pages by normalised URL', async () => {
    const page = await provider.scrape({ url: 'https://www.northwind-analytics.example/about/' });
    expect(page.markdown).toContain('founded in 2015');
  });

  it('reports pages outside the dataset as not found', async () => {
    await expect(
      provider.scrape({ url: 'https://northwind-analytics.example/careers' }),
    ).rejects.toMatchObject({
      kind: 'not_found',
    } satisfies Partial<ProviderError>);
  });
});

describe('DemoDatasetService (validation)', () => {
  it('rejects malformed dataset files with a clear message', () => {
    const dir = mkdtempSync(join(tmpdir(), 'duewise-demo-'));
    writeFileSync(join(dir, 'bad.json'), JSON.stringify({ id: 'Bad Id' }));
    expect(() => DemoDatasetService.load(dir)).toThrow(/Invalid demo dataset bad.json/);
  });

  it('treats a missing directory as no datasets', () => {
    expect(DemoDatasetService.load(join(tmpdir(), 'does-not-exist-duewise'))).toEqual([]);
  });
});
