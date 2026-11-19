import { Finding, Investigation } from '@prisma/client';
import { getField, ReportContent } from '@duewise/shared';
import { buildComparison, representative } from '../comparisons/comparison.service';
import { escapeMarkdown, renderMarkdown } from './report-generator.service';

describe('report markdown', () => {
  it('escapes untrusted text so it cannot inject links, HTML or structure', () => {
    expect(escapeMarkdown('[click](javascript:alert(1)) <script>x</script>\n# heading')).toBe(
      '\\[click\\]\\(javascript:alert\\(1\\)\\) \\<script\\>x\\</script\\> \\# heading',
    );
  });

  it('renders sections with numbered source references', () => {
    const content: ReportContent = {
      title: 'Check [Acme]',
      question: 'Is Acme legit?',
      category: 'Company',
      mode: 'INVESTIGATE',
      providerMode: 'DEMO',
      region: 'NG',
      generatedAt: '2026-11-18T00:00:00.000Z',
      summary: {
        headline: 'Findings: 1 supported by independent sources.',
        findingsByStatus: {
          SUPPORTED: 1,
          CONTRADICTED: 0,
          PARTIALLY_SUPPORTED: 0,
          INSUFFICIENT_EVIDENCE: 0,
          CONFLICTING_EVIDENCE: 0,
        },
        sourcesRetrieved: 2,
        independentDomains: 2,
      },
      claimAssessment: null,
      keyFindings: [
        {
          findingId: 'f1',
          label: 'Founding year',
          kind: 'fact',
          claim: 'Founding year: 2015',
          status: 'SUPPORTED',
          confidence: 0.75,
          explanation: 'Two sources agree.',
          supports: [1, 2],
          contradicts: [],
          mentions: [],
        },
      ],
      conflicts: [],
      warnings: [],
      gaps: [],
      sources: [
        {
          ref: 1,
          sourceId: 's1',
          title: 'About',
          url: 'https://acme.example/about',
          domain: 'acme.example',
          sourceType: 'subject_domain',
          status: 'RETRIEVED',
          retrievedAt: null,
        },
        {
          ref: 2,
          sourceId: 's2',
          title: 'Registry',
          url: 'https://reg.example/x',
          domain: 'reg.example',
          sourceType: 'registry',
          status: 'FAILED',
          retrievedAt: null,
        },
      ],
      limitations: ['Demo data.'],
      methodology: ['Pattern rules.'],
      disclaimer: 'Not advice.',
    };
    const md = renderMarkdown(content);
    expect(md).toContain('# Check \\[Acme\\]');
    expect(md).toContain(
      '- **Founding year: 2015** — Supported (confidence 0.75). Two sources agree. _Supported by [1][2]._',
    );
    expect(md).toContain(
      '2. Registry — reg.example (business registry, failed). <https://reg.example/x>',
    );
    expect(md).toContain('## Limitations');
    expect(md).not.toContain('## Warning signs');
  });
});

describe('comparison', () => {
  const inv = (id: string, title: string) => ({ id, title }) as Investigation;
  const finding = (
    investigationId: string,
    fieldKey: string,
    status: Finding['status'],
    value: unknown,
    claim: string,
  ) =>
    ({
      id: `${investigationId}-${fieldKey}`,
      investigationId,
      fieldKey,
      status,
      value,
      claim,
      confidence: 0.7,
      kind: 'fact',
      sources: [{ sourceId: `${investigationId}-src` }],
    }) as unknown as Finding & { sources: Array<{ sourceId: string }> };

  it('computes representatives for values and ranges', () => {
    expect(representative({ kind: 'weight', kg: 1.3 })).toEqual({ numeric: 1.3, unit: 'weight' });
    expect(
      representative([
        { kind: 'money', amount: 899, currency: 'USD' },
        { kind: 'money', amount: 949, currency: 'USD' },
      ]),
    ).toEqual({ numeric: 924, unit: 'USD' });
    expect(
      representative([
        { kind: 'money', amount: 899, currency: 'USD' },
        { kind: 'money', amount: 1000, currency: 'EUR' },
      ]),
    ).toBeNull();
  });

  it('marks best values only where comparable and lists trade-offs', () => {
    const options = [inv('a', 'Lumen 14'), inv('b', 'Corvo 14')];
    const criteria = ['price', 'weight', 'batteryLife', 'rating'].map((k) => getField(k)!);
    const findings = [
      finding(
        'a',
        'price',
        'SUPPORTED',
        [
          { kind: 'money', amount: 899, currency: 'USD' },
          { kind: 'money', amount: 949, currency: 'USD' },
        ],
        'Price: USD 899 to USD 949',
      ),
      finding(
        'b',
        'price',
        'SUPPORTED',
        [
          { kind: 'money', amount: 849, currency: 'USD' },
          { kind: 'money', amount: 879, currency: 'USD' },
        ],
        'Price: USD 849 to USD 879',
      ),
      finding('a', 'weight', 'SUPPORTED', { kind: 'weight', kg: 1.3 }, 'Weight: 1.3 kg'),
      finding('b', 'weight', 'SUPPORTED', { kind: 'weight', kg: 1.45 }, 'Weight: 1.45 kg'),
      finding(
        'a',
        'batteryLife',
        'CONFLICTING_EVIDENCE',
        [],
        'Battery life: sources disagree (up to 14 hours vs 9.17 hours)',
      ),
      finding(
        'b',
        'batteryLife',
        'SUPPORTED',
        { kind: 'hours', hours: 10.5, qualifier: null },
        'Battery life: 10.5 hours',
      ),
    ];
    const result = buildComparison(options, criteria, findings);
    const row = (key: string) => result.rows.find((r) => r.fieldKey === key)!;

    expect(row('price').cells.map((c) => c.isBest)).toEqual([false, true]);
    expect(row('weight').cells.map((c) => c.isBest)).toEqual([true, false]);
    // Conflicting evidence is never ranked; one comparable value alone is not a "best".
    expect(row('batteryLife').cells.map((c) => c.isBest)).toEqual([false, false]);
    expect(
      row('rating').cells.every((c) => c.status === 'INSUFFICIENT_EVIDENCE' && c.display === null),
    ).toBe(true);
    expect(row('price').cells[0]).toMatchObject({
      display: 'USD 899 to USD 949',
      sourceIds: ['a-src'],
    });

    expect(result.tradeOffs).toEqual([
      {
        investigationId: 'a',
        label: 'Lumen 14',
        strengths: ['Weight'],
        weaknesses: ['Price'],
        unknowns: ['Battery life', 'Rating (out of 5)'],
      },
      {
        investigationId: 'b',
        label: 'Corvo 14',
        strengths: ['Price'],
        weaknesses: ['Weight'],
        unknowns: ['Rating (out of 5)'],
      },
    ]);
  });
});
