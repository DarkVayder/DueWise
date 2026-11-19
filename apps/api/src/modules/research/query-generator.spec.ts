import { extractSubject, planQueries, QUERY_TEMPLATES } from './query-generator.service';
import { INVESTIGATION_CATEGORY_KEYS } from '@duewise/shared';

describe('extractSubject', () => {
  it.each([
    ['Is Northwind Analytics legit?', 'Northwind Analytics'],
    ['Northwind Analytics company reviews', 'Northwind Analytics'],
    ['Was Northwind Analytics really founded in 2015?', 'Northwind Analytics'],
    ['Lumen 14 laptop review battery life', 'Lumen 14 laptop'],
    ['Should I join Acme Ltd?', 'Acme Ltd'],
    ['is it legit?', 'is it legit?'], // nothing left: fall back to the question
  ])('%s → %s', (query, subject) => {
    expect(extractSubject(query)).toBe(subject);
  });
});

describe('planQueries', () => {
  it('has templates for every category, starting with the user question', () => {
    for (const key of INVESTIGATION_CATEGORY_KEYS) {
      expect(QUERY_TEMPLATES[key]?.[0]).toBe('{q}');
    }
  });

  it('keeps the question first, applies templates, carries the region and respects the cap', () => {
    const planned = planQueries(
      { category: 'company', query: 'Is Northwind Analytics legit?', region: 'NG' },
      3,
    );
    expect(planned).toEqual([
      { query: 'Is Northwind Analytics legit?', location: 'NG', template: '{q}' },
      {
        query: 'Northwind Analytics company registration',
        location: 'NG',
        template: '{s} company registration',
      },
      { query: 'Northwind Analytics reviews', location: 'NG', template: '{s} reviews' },
    ]);
  });

  it('removes duplicate queries and falls back to general templates', () => {
    const planned = planQueries({ category: 'unknown', query: 'Acme', region: null }, 5);
    expect(planned.map((p) => p.query)).toEqual(['Acme']);
  });
});
