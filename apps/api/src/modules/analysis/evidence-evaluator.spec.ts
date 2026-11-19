import type { ExtractedValue, SourceType } from '@duewise/shared';
import { Observation, WarningObservation } from '../extraction/evidence-extractor.service';
import { EvaluatedSource, EvidenceEvaluatorService } from './evidence-evaluator.service';

const evaluator = new EvidenceEvaluatorService();

const src = (id: string, domain: string, sourceType: SourceType): EvaluatedSource => ({
  id,
  domain,
  sourceType,
  title: id,
  url: `https://${domain}/${id}`,
});
const year = (y: number): ExtractedValue => ({ kind: 'year', year: y });
const obs = (fieldKey: string, sourceId: string, value: ExtractedValue): Observation => ({
  fieldKey,
  sourceId,
  value,
  excerpt: `${fieldKey} excerpt from ${sourceId}`,
});

const official = src('official', 'acme.example', 'subject_domain');
const registry = src('registry', 'registry.gov-biz.example', 'registry');
const news = src('news', 'news.example', 'news');
const newsMirror = src('mirror', 'www.news.example', 'news');
const sources = [official, registry, news, newsMirror];

const run = (
  observations: Observation[],
  extra: Partial<Parameters<EvidenceEvaluatorService['evaluate']>[0]> = {},
) =>
  evaluator.evaluate({
    category: 'company',
    sources,
    observations,
    warnings: [],
    claim: null,
    ...extra,
  });
const field = (findings: ReturnType<typeof run>, key: string) =>
  findings.find((f) => f.fieldKey === key)!;

describe('EvidenceEvaluatorService', () => {
  it('marks agreement across independent domains as supported', () => {
    const f = field(
      run([obs('foundedYear', 'official', year(2015)), obs('foundedYear', 'registry', year(2015))]),
      'foundedYear',
    );
    expect(f).toMatchObject({ status: 'SUPPORTED', kind: 'fact', claim: 'Founding year: 2015' });
    expect(f.links.map((l) => l.relationship)).toEqual(['SUPPORTS', 'SUPPORTS']);
    expect(f.confidence).toBeGreaterThan(0.6);
    expect(f.confidence).toBeLessThanOrEqual(0.95);
  });

  it('does not count subdomains of one site as independent', () => {
    const f = field(
      run([obs('foundedYear', 'news', year(2015)), obs('foundedYear', 'mirror', year(2015))]),
      'foundedYear',
    );
    expect(f.status).toBe('PARTIALLY_SUPPORTED');
  });

  it('flags self-published single-source facts as partial', () => {
    const f = field(
      run([obs('registrationNumber', 'official', { kind: 'text', text: 'RC-1' })]),
      'registrationNumber',
    );
    expect(f.status).toBe('PARTIALLY_SUPPORTED');
    expect(f.explanation).toMatch(/self-published/);
    expect(f.confidence).toBeLessThanOrEqual(0.6);
  });

  it('reports disagreement on single-valued fields as conflicting, with each value attributed', () => {
    const f = field(
      run([
        obs('foundedYear', 'official', year(2015)),
        obs('foundedYear', 'news', year(2016)),
        obs('foundedYear', 'registry', year(2017)),
      ]),
      'foundedYear',
    );
    expect(f.status).toBe('CONFLICTING_EVIDENCE');
    expect(f.claim).toBe('Founding year: sources disagree (2015 vs 2016 vs 2017)');
    expect(f.explanation).toMatch(
      /2015 \(acme\.example\).*2016 \(news\.example\).*2017 \(registry\.gov-biz\.example\)/,
    );
    expect(f.explanation).toMatch(/can legitimately differ/);
    expect(f.links.every((l) => l.relationship === 'MENTIONS')).toBe(true);
  });

  it('reports expected but missing attributes as gaps without implying falsehood', () => {
    const gaps = run([]).filter((f) => f.kind === 'gap');
    expect(gaps.map((g) => g.fieldKey).sort()).toEqual([
      'companyStatus',
      'foundedYear',
      'registrationNumber',
    ]);
    expect(gaps[0]).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', confidence: 0, links: [] });
    expect(gaps[0]!.explanation).toMatch(/does not mean the information is false/);
  });

  describe('claims (VERIFY mode)', () => {
    const claim = { fieldKey: 'foundedYear', value: year(2015) };

    it('supports, contradicts or flags conflict', () => {
      const supported = field(
        run(
          [obs('foundedYear', 'official', year(2015)), obs('foundedYear', 'registry', year(2015))],
          { claim },
        ),
        'foundedYear',
      );
      expect(supported).toMatchObject({ kind: 'claim', status: 'SUPPORTED' });

      const contradicted = field(
        run([obs('foundedYear', 'registry', year(2017)), obs('foundedYear', 'news', year(2017))], {
          claim,
        }),
        'foundedYear',
      );
      expect(contradicted.status).toBe('CONTRADICTED');
      expect(contradicted.links.every((l) => l.relationship === 'CONTRADICTS')).toBe(true);

      const conflicting = field(
        run(
          [obs('foundedYear', 'official', year(2015)), obs('foundedYear', 'registry', year(2017))],
          { claim },
        ),
        'foundedYear',
      );
      expect(conflicting.status).toBe('CONFLICTING_EVIDENCE');
      expect(conflicting.links.map((l) => l.relationship).sort()).toEqual([
        'CONTRADICTS',
        'SUPPORTS',
      ]);
    });

    it('reports insufficient evidence for a claim nobody addresses', () => {
      const f = field(run([], { claim }), 'foundedYear');
      expect(f).toMatchObject({ kind: 'claim', status: 'INSUFFICIENT_EVIDENCE' });
    });

    it('puts the claim first', () => {
      const findings = run([obs('foundedYear', 'registry', year(2017))], { claim });
      expect(findings[0]?.kind).toBe('claim');
    });
  });

  it('summarises ranges for multi-valued fields', () => {
    const findings = evaluator.evaluate({
      category: 'product',
      sources,
      claim: null,
      warnings: [],
      observations: [
        obs('price', 'official', { kind: 'money', amount: 899, currency: 'USD' }),
        obs('price', 'news', { kind: 'money', amount: 949, currency: 'USD' }),
      ],
    });
    expect(field(findings, 'price')).toMatchObject({
      claim: 'Price: USD 899 to USD 949',
      status: 'SUPPORTED',
    });
  });

  it('turns warning observations and lookalike domains into warnings', () => {
    const warnings: WarningObservation[] = [
      {
        warningId: 'gift-card-payment',
        label: 'Payment requested in gift cards',
        excerpt: 'pay by gift card',
        sourceId: 'news',
      },
    ];
    const lookalike = src('apply', 'acme-apply.example', 'subject_domain');
    const findings = evaluator.evaluate({
      category: 'opportunity',
      sources: [...sources, lookalike],
      observations: [],
      warnings,
      claim: null,
    });
    const gift = field(findings, 'warning:gift-card-payment');
    expect(gift).toMatchObject({ kind: 'warning', status: 'PARTIALLY_SUPPORTED' });
    expect(gift.explanation).toMatch(/not proof/);
    expect(field(findings, 'warning:multiple-subject-domains').explanation).toMatch(
      /acme\.example, acme-apply\.example/,
    );
  });

  it('explains a fee conflict where the subject site says there is no fee', () => {
    const f = field(
      evaluator.evaluate({
        category: 'opportunity',
        sources,
        warnings: [],
        claim: null,
        observations: [
          obs('applicationFee', 'official', { kind: 'fee', none: true }),
          obs('applicationFee', 'news', { kind: 'fee', none: false, amount: 85, currency: 'USD' }),
        ],
      }),
      'applicationFee',
    );
    expect(f.status).toBe('CONFLICTING_EVIDENCE');
    expect(f.explanation).toMatch(/common warning sign/);
  });
});
