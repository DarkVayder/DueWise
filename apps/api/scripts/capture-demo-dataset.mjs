// Records a real live research run into a demo dataset, so demo mode can show genuine data
// after the Oxylabs welcome credit is gone.
//
//   npm run build -w @duewise/api
//   npm run demo:capture -w @duewise/api -- --id acme-ng --title "Acme Ltd" --category company \
//     --query "Acme Ltd Lagos reviews" --location NG --pages 3 --confirm-live
//
// COSTS CREDITS: 1 search + up to --pages scrapes (max 5). Uses OXYLABS_WEB_API_KEY and requires
// OXYLABS_LIVE_ENABLED=true plus the explicit --confirm-live flag. These calls are not recorded in
// the usage table, so keep captures small. Review the output for personal data before committing.
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));

const { values } = parseArgs({
  options: {
    id: { type: 'string' },
    title: { type: 'string' },
    category: { type: 'string', default: 'general' },
    query: { type: 'string' },
    location: { type: 'string' },
    pages: { type: 'string', default: '3' },
    keywords: { type: 'string' },
    'confirm-live': { type: 'boolean', default: false },
  },
});

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!values.id || !/^[a-z0-9-]+$/.test(values.id))
  fail('--id is required (lowercase letters, digits, dashes).');
if (!values.title || !values.query) fail('--title and --query are required.');
if (!values['confirm-live'])
  fail('This spends Oxylabs credits. Re-run with --confirm-live to proceed.');
if (!process.env.OXYLABS_WEB_API_KEY) fail('OXYLABS_WEB_API_KEY is not set.');
if (!/^(true|1|yes)$/i.test(process.env.OXYLABS_LIVE_ENABLED ?? ''))
  fail('OXYLABS_LIVE_ENABLED is not true.');

const clientPath = join(root, 'dist/modules/providers/oxylabs/oxylabs.client.js');
if (!existsSync(clientPath)) fail('Build the API first: npm run build -w @duewise/api');
const { OxylabsClient } = require(clientPath);
const { checkUrl } = require(join(root, 'dist/modules/sources/url-safety.js'));

const pages = Math.min(5, Math.max(0, Number(values.pages) || 0));
const location = values.location?.toUpperCase();
const client = new OxylabsClient({
  baseUrl: (process.env.OXYLABS_BASE_URL ?? 'https://webapi.oxylabs.io').replace(/\/+$/, ''),
  apiKey: process.env.OXYLABS_WEB_API_KEY,
});

let requests = 0;
console.log(`Searching: ${values.query}`);
requests++;
const search = await client.search(
  { query: values.query, max_results: 10, ...(location ? { location } : {}) },
  30_000,
);
const results = search.results
  .filter((r) => checkUrl(r.url).ok)
  .map((r, i) => ({
    title: r.title ?? r.url,
    url: r.url,
    snippet: r.outline?.length ? r.outline.join(' … ') : null,
    position: r.metadata?.position ?? i + 1,
  }));

const captured = [];
for (const result of results.slice(0, pages)) {
  console.log(`Retrieving: ${result.url}`);
  requests++;
  try {
    const page = await client.scrape(
      { url: result.url, output: ['markdown'], ...(location ? { location } : {}) },
      60_000,
    );
    const first = page.results[0];
    if (first?.markdown) {
      captured.push({
        url: result.url,
        finalUrl: first.metadata?.url ?? result.url,
        markdown: first.markdown,
      });
    }
  } catch (err) {
    console.warn(`  skipped: ${err.message}`);
  }
}

const dataset = {
  id: values.id,
  title: values.title,
  category: values.category,
  provenance: 'captured',
  notice: `Captured from live web research on ${new Date().toISOString().slice(0, 10)}. Content belongs to the original publishers and may be out of date.`,
  capturedAt: new Date().toISOString(),
  sampleQuery: values.query,
  keywords: (values.keywords ?? values.title)
    .split(',')
    .map((k) => k.trim())
    .filter((k) => k.length >= 3),
  searches: [{ query: values.query, location: location ?? null, results }],
  pages: captured,
};

const out = join(root, 'src/modules/providers/demo/datasets', `${values.id}.json`);
writeFileSync(out, `${JSON.stringify(dataset, null, 2)}\n`);
console.log(
  `Wrote ${out} (${results.length} results, ${captured.length} pages, ${requests} live requests).`,
);
