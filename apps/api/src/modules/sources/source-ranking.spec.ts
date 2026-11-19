import {
  classifySource,
  domainNamesSubject,
  registrableDomain,
  SourceRankingService,
  subjectTokens,
} from './source-ranking.service';

describe('registrableDomain', () => {
  it.each([
    ['news.bbc.co.uk', 'bbc.co.uk'],
    ['www.example.com', 'example.com'],
    ['shop.jumia.com.ng', 'jumia.com.ng'],
    ['registry.ng-business.example', 'ng-business.example'],
  ])('%s → %s', (host, expected) => expect(registrableDomain(host)).toBe(expected));
});

describe('classifySource', () => {
  const tokens = subjectTokens('Northwind Analytics');
  const c = (url: string, title = 'Page') =>
    classifySource({ url, domain: new URL(url).hostname, title }, tokens);

  it.each([
    ['https://registry.ng-business.example/companies/RC-1', 'registry'],
    ['https://www.gov.uk/x', 'government'],
    ['https://cac.gov.ng/search', 'registry'],
    ['https://northwind-analytics.example/about', 'subject_domain'],
    ['https://workvoices.example/companies/northwind/reviews', 'reviews'],
    ['https://techdesk-africa.example/news/northwind-funding', 'news'],
    ['https://scholarshipwatch.example/forum/thread', 'forum'],
    ['https://shopgrid.example/p/item', 'marketplace'],
    ['https://random.example/page', 'other'],
  ])('%s → %s', (url, type) => expect(c(url)).toBe(type));

  it('recognises subject-named domains but ignores generic words', () => {
    const fellowship = subjectTokens('Global Futures Fellowship');
    expect(domainNamesSubject('globalfutures-foundation.example', fellowship)).toBe(true);
    expect(domainNamesSubject('global-futures-fellowship-apply.example', fellowship)).toBe(true);
    expect(domainNamesSubject('global-news.example', fellowship)).toBe(false);
    expect(domainNamesSubject('lumen-computing.example', subjectTokens('Lumen 14 laptop'))).toBe(
      true,
    );
  });
});

describe('SourceRankingService.select', () => {
  const ranking = new SourceRankingService();
  const r = (url: string, position: number, title: string) => ({
    url,
    position,
    title,
    snippet: null,
  });
  const results = [
    r(
      'https://workvoices.example/companies/northwind-analytics/reviews',
      1,
      'Northwind Analytics reviews',
    ),
    r(
      'https://workvoices.example/companies/northwind-analytics/salaries',
      2,
      'Northwind Analytics salaries',
    ),
    r(
      'https://registry.ng-business.example/companies/RC-1849203',
      3,
      'NORTHWIND ANALYTICS LIMITED',
    ),
    r('https://northwind-analytics.example/about', 4, 'About Northwind Analytics'),
    r('http://10.0.0.1/internal', 5, 'Northwind Analytics internal'),
    r('https://unrelated.example/', 6, 'Something else'),
  ];

  it('prefers relevant, diverse sources and drops unsafe ones', () => {
    const picked = ranking.select(results, 'Is Northwind Analytics legit?', new Set(), 3);
    expect(picked[0]?.sourceType).toBe('registry');
    expect(picked.map((p) => p.sourceType).sort()).toEqual([
      'registry',
      'reviews',
      'subject_domain',
    ]);
    // A second page from the same review site loses to a different domain.
    expect(picked.some((p) => p.url.endsWith('/salaries'))).toBe(false);
    expect(picked.every((p) => p.relevanceScore > 0 && p.relevanceScore <= 1)).toBe(true);
    expect(picked.some((p) => p.url.includes('10.0.0.1'))).toBe(false);
  });

  it('skips already-selected URLs and avoids repeating domains across queries', () => {
    const first = ranking.select(results, 'Northwind Analytics', new Set(), 3);
    const second = ranking.select(
      results,
      'Northwind Analytics',
      new Set(first.map((f) => f.normalizedUrl)),
      1,
      first,
    );
    expect(first.map((f) => f.normalizedUrl)).not.toContain(second[0]?.normalizedUrl);
  });
});
