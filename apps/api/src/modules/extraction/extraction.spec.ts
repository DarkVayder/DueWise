import { DemoDatasetService } from '../providers/demo/demo-datasets.service';
import { EvidenceExtractorService } from './evidence-extractor.service';
import { detectWarnings, FIELD_EXTRACTORS } from './extractors';
import { markdownToSentences } from './text';
import { displayValue, findMoney, parseDate, valuesAgree } from './values';

describe('markdownToSentences', () => {
  it('flattens tables, headings, emphasis and links into sentences', () => {
    const md = [
      '# Title',
      '',
      '| Field | Value |',
      '| --- | --- |',
      '| Founded | **2015** |',
      '',
      'See [our page](https://x.example/a) for *more*. Second sentence here.',
      '```',
      'code is ignored',
      '```',
    ].join('\n');
    expect(markdownToSentences(md)).toEqual([
      'Title',
      'Field: Value',
      'Founded: 2015',
      'See our page for more.',
      'Second sentence here.',
    ]);
  });
});

describe('value parsing', () => {
  it('finds money in several notations', () => {
    expect(
      findMoney('From USD 899 or $1,249.50 or 2.5 million naira or ₦45,000').map(
        (m) => `${m.currency} ${m.amount}`,
      ),
    ).toEqual(['USD 899', 'USD 1249.5', 'NGN 2500000', 'NGN 45000']);
  });

  it('normalises dates', () => {
    expect(parseDate('closes on 31st Jan 2026')).toBe('31 January 2026');
    expect(parseDate('by March 5')).toBe('5 March');
    expect(parseDate('no date')).toBeNull();
  });

  it('compares values with kind-specific tolerance', () => {
    expect(valuesAgree({ kind: 'weight', kg: 1.3 }, { kind: 'weight', kg: 1.35 })).toBe(true);
    expect(
      valuesAgree(
        { kind: 'hours', hours: 14, qualifier: 'up to' },
        { kind: 'hours', hours: 9.17, qualifier: null },
      ),
    ).toBe(false);
    expect(
      valuesAgree(
        { kind: 'text', text: '12 Admiralty Way, Lekki' },
        { kind: 'text', text: '12 admiralty way lekki' },
      ),
    ).toBe(true);
    expect(
      valuesAgree(
        { kind: 'fee', none: true },
        { kind: 'fee', none: false, amount: 85, currency: 'USD' },
      ),
    ).toBe(false);
    expect(displayValue({ kind: 'storage', gb: 1024 })).toBe('1 TB');
  });
});

describe('field extractors', () => {
  const run = (key: keyof typeof FIELD_EXTRACTORS, sentence: string) =>
    FIELD_EXTRACTORS[key](sentence).map(displayValue);

  it.each([
    ['foundedYear', 'Northwind Analytics was founded in 2015 in Lagos.', ['2015']],
    ['foundedYear', 'Date of incorporation: 14 March 2017', ['2017']],
    ['foundedYear', 'Published 9 May 2022', []],
    ['foundedYear', 'Since the new funding, payroll has been on time.', []],
    ['registrationNumber', 'Registered in Nigeria under RC 1849203.', ['RC-1849203']],
    ['registrationNumber', 'Company number: 09876543', ['09876543']],
    ['companyStatus', 'Status: Active', ['active']],
    [
      'address',
      'Registered address: 12 Admiralty Way, Lekki Phase 1, Lagos',
      ['12 Admiralty Way, Lekki Phase 1, Lagos'],
    ],
    ['fundingRaised', 'The startup has raised a $1.2 million seed round.', ['USD 1,200,000']],
    ['price', 'Price: from USD 899.', ['USD 899']],
    ['price', 'USD 949.00 - In stock - Ships in 2 days', ['USD 949']],
    ['price', 'Research budget of up to USD 5,000', []],
    ['rating', 'Overall rating: 3.4 / 5 (41 reviews)', ['3.4/5']],
    ['rating', 'Verdict: 7/10', ['3.5/5']],
    ['batteryLife', 'Battery: Up to 14 hours (manufacturer test)', ['up to 14 hours']],
    [
      'batteryLife',
      'The laptop lasted 9 hours 10 minutes, short of the 14 hours advertised.',
      ['9.17 hours'],
    ],
    ['weight', 'Our review unit weighed 1.35 kg.', ['1.35 kg']],
    ['memory', 'Lumen 14 Laptop - 16GB RAM, 512GB SSD', ['16 GB']],
    ['storage', 'Lumen 14 Laptop - 16GB RAM, 512GB SSD', ['512 GB']],
    ['bedrooms', 'Spacious two-bedroom flat in Lekki', ['2']],
    ['applicationFee', 'There is no application fee.', ['No fee']],
    [
      'applicationFee',
      'The Foundation never asks applicants for payment at any stage.',
      ['No fee'],
    ],
    ['applicationFee', 'Pay the USD 85 processing fee within 48 hours.', ['USD 85']],
    ['applicationFee', 'Monthly stipend and research budget of USD 5,000.', []],
    ['deadline', 'Applications close on 31 January.', ['31 January']],
    ['fullyFunded', 'A fully funded one-year research fellowship.', ['Yes']],
  ] as Array<[keyof typeof FIELD_EXTRACTORS, string, string[]]>)(
    '%s: %s',
    (key, sentence, expected) => {
      expect(run(key, sentence)).toEqual(expected);
    },
  );
});

describe('warning signs', () => {
  it('detects warning patterns and respects negation', () => {
    const ids = (s: string, category = 'opportunity') =>
      detectWarnings(s, category).map((w) => w.id);
    expect(ids('Pay by bank transfer or gift card within 48 hours.')).toEqual([
      'gift-card-payment',
      'pressure-to-act',
    ]);
    expect(ids('Send your receipt on WhatsApp.')).toEqual(['messaging-app']);
    expect(ids('Do not pay; apply only on the official site.')).toEqual(['advises-not-to-pay']);
    expect(ids('There have been no reports of fraud.')).toEqual([]);
    expect(ids('Salaries were paid late several times in 2023.', 'company')).toEqual([
      'late-salaries',
    ]);
    expect(ids('Salaries were paid late several times in 2023.', 'product')).toEqual([]);
  });
});

describe('EvidenceExtractorService on demo datasets', () => {
  const extractor = new EvidenceExtractorService();
  const datasets = new DemoDatasetService();
  const page = (url: string) => ({ id: url, contentMarkdown: datasets.page(url)!.markdown });

  it('extracts company facts from a registry page', () => {
    const { observations } = extractor.extract(
      page('https://registry.ng-business.example/companies/RC-1849203'),
      'company',
    );
    const byField = Object.fromEntries(
      observations.map((o) => [o.fieldKey, displayValue(o.value)]),
    );
    expect(byField).toMatchObject({
      foundedYear: '2017',
      registrationNumber: 'RC-1849203',
      companyStatus: 'active',
      address: '12 Admiralty Way, Lekki Phase 1, Lagos',
    });
    expect(observations.find((o) => o.fieldKey === 'foundedYear')?.excerpt).toBe(
      'Date of incorporation: 14 March 2017',
    );
  });

  it('finds warning signs on the lookalike scholarship page', () => {
    const { warnings, observations } = extractor.extract(
      page('https://global-futures-fellowship-apply.example/'),
      'opportunity',
    );
    expect(warnings.map((w) => w.warningId).sort()).toEqual([
      'gift-card-payment',
      'messaging-app',
      'pressure-to-act',
    ]);
    expect(observations.find((o) => o.fieldKey === 'applicationFee')?.value).toEqual({
      kind: 'fee',
      none: false,
      amount: 85,
      currency: 'USD',
    });
  });

  it('does not extract fields outside the category schema', () => {
    const { observations } = extractor.extract(
      page('https://lumen-computing.example/laptops/lumen-14'),
      'company',
    );
    expect(observations.map((o) => o.fieldKey)).not.toContain('batteryLife');
  });

  it('recognises a checkable claim in a question', () => {
    expect(
      extractor.extractClaim('Was Northwind Analytics really founded in 2015?', 'company'),
    ).toEqual({
      fieldKey: 'foundedYear',
      value: { kind: 'year', year: 2015 },
    });
    expect(extractor.extractClaim('Is Northwind Analytics a good employer?', 'company')).toBeNull();
  });
});
