import type { ExtractedValue, ExtractionFieldKey } from '@duewise/shared';
import { negatedBefore } from './text';
import { DATE_PATTERN, findMoney, parseDate } from './values';

/**
 * Deterministic, pattern-based extractors. Each one looks at a single sentence and returns the
 * normalised values it can recognise. They are deliberately conservative: they miss information
 * phrased in unexpected ways rather than guess, and they do not understand meaning. Every
 * extracted value keeps the sentence it came from so a person can check it.
 */
export type FieldExtractor = (sentence: string) => ExtractedValue[];

const first = <T>(values: T[]): T[] => values.slice(0, 1);

const NON_PRICE_MONEY =
  /\b(fees?|rais(?:ed|es|ing)|funding|budget|stipend|salary|salaries|grant|revenue|valuation|investment)\b/i;
const PRICE_CONTEXT =
  /\b(price[ds]?|costs?|from|sells? for|retails?|in stock|rent|per (?:month|annum|year)|asking|buy)\b/i;
const FUNDING_CONTEXT =
  /\b(rais(?:ed|es|ing)|secured|closed)\b[^.]{0,60}\b(round|funding|investment|seed|series)\b|\b(seed|series [a-e]|funding) round\b/i;
const FEE_CONTEXT = /\b(fees?|charges?|pay(?:ment)?|deposit)\b/i;
const NO_FEE =
  /\bno (?:application |processing |registration |hidden )?fees?\b|\bfree (?:to apply|of charge)\b|\bnever (?:charges?|asks? (?:\w+ ){0,2}for (?:payment|money|a fee|fees))\b|\bdoes not charge\b|\b(?:will|do|does) not (?:ask for|request) (?:any )?(?:payment|money|fees?)\b/i;

export const FIELD_EXTRACTORS: Record<ExtractionFieldKey, FieldExtractor> = {
  foundedYear: (s) =>
    first(
      [
        ...s.matchAll(
          /\b(founded|established|incorporat(?:ed|ion)|launched|started operations|in business since|operating since)\b[^.\n]{0,40}?\b(1[89]\d{2}|20[0-4]\d)\b/gi,
        ),
      ].map((m) => ({ kind: 'year' as const, year: Number(m[2]) })),
    ),

  registrationNumber: (s) => {
    const m =
      /\b(RC|BN|IT)[-\s]?(\d{4,9})\b/.exec(s) ??
      /\b(?:registration|company|registered|reg\.?)\s*(?:number|no\.?|#)\s*[:|]?\s*([A-Z]{1,4})?[-\s]?(\d{4,12})\b/i.exec(
        s,
      );
    if (!m) return [];
    const prefix = m[1] ? `${m[1].toUpperCase()}-` : '';
    return [{ kind: 'text', text: `${prefix}${m[2]}` }];
  },

  companyStatus: (s) => {
    const m =
      /\b(?:company |registration )?status\s*[:|]\s*(active|inactive|dissolved|struck off|in liquidation|liquidated|closed|suspended)\b/i.exec(
        s,
      );
    return m ? [{ kind: 'text', text: m[1]!.toLowerCase() }] : [];
  },

  address: (s) => {
    const m =
      /\b(?:headquarters|head office|registered address|registered office|office address)\s*[:|]\s*([^|]{6,140})/i.exec(
        s,
      );
    if (!m) return [];
    const text = m[1]!.replace(/[.;]+$/, '').trim();
    return text.length >= 6 ? [{ kind: 'text', text }] : [];
  },

  fundingRaised: (s) =>
    FUNDING_CONTEXT.test(s)
      ? first(findMoney(s)).map((m) => ({
          kind: 'money' as const,
          amount: m.amount,
          currency: m.currency,
        }))
      : [],

  price: (s) => {
    if (NON_PRICE_MONEY.test(s)) return [];
    const money = findMoney(s);
    if (!money.length) return [];
    const short = s.split(/\s+/).length <= 8;
    if (!PRICE_CONTEXT.test(s) && !short) return [];
    return first(money).map((m) => ({
      kind: 'money' as const,
      amount: m.amount,
      currency: m.currency,
    }));
  },

  rating: (s) => {
    const values: ExtractedValue[] = [];
    if (/\b(rating|rated|stars?|verdict|score|overall)\b/i.test(s)) {
      for (const m of s.matchAll(/\b(\d{1,2}(?:\.\d)?)\s*(?:\/|out of)\s*(5|10)\b/gi)) {
        const value = Number(m[1]);
        const scale = Number(m[2]);
        if (value <= scale)
          values.push({
            kind: 'rating',
            outOf5: round1((value / scale) * 5),
            raw: `${m[1]}/${m[2]}`,
          });
      }
    }
    if (values.length === 0) {
      const m = /\b(\d(?:\.\d)?)\s*stars?\b/i.exec(s);
      if (m && Number(m[1]) <= 5)
        values.push({ kind: 'rating', outOf5: Number(m[1]), raw: `${m[1]} stars` });
    }
    return first(values);
  },

  batteryLife: (s) => {
    if (!/\b(battery|lasted|lasts|runtime|unplugged)\b/i.test(s)) return [];
    const m =
      /\b(up to\s+)?(\d{1,2}(?:\.\d)?)\s*(?:hours?|hrs?|h)\b(?:\s*(?:and\s*)?(\d{1,2})\s*min(?:ute)?s?)?/i.exec(
        s,
      );
    if (!m) return [];
    const hours = Number(m[2]) + (m[3] ? Number(m[3]) / 60 : 0);
    return [{ kind: 'hours', hours: round2(hours), qualifier: m[1] ? 'up to' : null }];
  },

  weight: (s) => {
    const m =
      /\b(?:weigh(?:s|ed|t|ing)?)\b[^.\n]{0,30}?(\d+(?:\.\d+)?)\s*(kg|kilograms?|g|grams?|lbs?|pounds)\b/i.exec(
        s,
      );
    if (!m) return [];
    const n = Number(m[1]);
    const unit = m[2]!.toLowerCase();
    const kg = unit.startsWith('k') ? n : unit.startsWith('g') ? n / 1000 : n * 0.4536;
    return kg > 0 && kg < 1000 ? [{ kind: 'weight', kg: round2(kg) }] : [];
  },

  memory: (s) => {
    const m =
      /\b(\d{1,3})\s?GB\s*(?:of\s*)?(?:RAM|memory|LPDDR\w*|DDR\w*)\b/i.exec(s) ??
      /\b(?:memory|ram)\s*[:|]?\s*(\d{1,3})\s?GB\b/i.exec(s);
    return m ? [{ kind: 'storage', gb: Number(m[1]) }] : [];
  },

  storage: (s) => {
    const m =
      /\b(\d{1,4}(?:\.\d)?)\s?(GB|TB)\s*(?:of\s*)?(?:SSD|storage|HDD|NVMe|eMMC|UFS)\b/i.exec(s) ??
      /\bstorage\s*[:|]?\s*(\d{1,4}(?:\.\d)?)\s?(GB|TB)\b/i.exec(s);
    if (!m) return [];
    const gb = Number(m[1]) * (m[2]!.toUpperCase() === 'TB' ? 1024 : 1);
    return [{ kind: 'storage', gb }];
  },

  bedrooms: (s) => {
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
    const m = /\b(\d{1,2}|one|two|three|four|five|six)[- ]?(?:bed(?:room)?s?|br)\b/i.exec(s);
    if (!m) return [];
    const count = words[m[1]!.toLowerCase()] ?? Number(m[1]);
    return count > 0 && count < 30 ? [{ kind: 'count', count }] : [];
  },

  applicationFee: (s) => {
    if (NO_FEE.test(s)) return [{ kind: 'fee', none: true }];
    if (!FEE_CONTEXT.test(s) || /\b(stipend|budget|salary|funding|grant)\b/i.test(s)) return [];
    return first(findMoney(s)).map((m) => ({
      kind: 'fee' as const,
      none: false as const,
      amount: m.amount,
      currency: m.currency,
    }));
  },

  deadline: (s) => {
    const m = new RegExp(
      `\\b(deadline|closes?|closing date|close on|apply by|applications close)\\b[^.\\n]{0,30}?(${DATE_PATTERN.source})`,
      'i',
    ).exec(s);
    const date = m ? parseDate(m[2]!) : null;
    return date ? [{ kind: 'date', text: date }] : [];
  },

  fullyFunded: (s) => {
    if (/\bfully[- ]funded\b/i.test(s)) return [{ kind: 'flag', value: true }];
    if (/\bpartially[- ]funded\b|\bself[- ]funded\b/i.test(s))
      return [{ kind: 'flag', value: false }];
    return [];
  },
};

// ---------------------------------------------------------------------------
// Warning signs
// ---------------------------------------------------------------------------

export interface WarningDefinition {
  id: string;
  label: string;
  pattern: RegExp;
  /** Ignore matches preceded by a negation ("no reports of fraud"). */
  negatable: boolean;
  categories: readonly string[] | 'all';
}

export const WARNING_SIGNS: WarningDefinition[] = [
  {
    id: 'gift-card-payment',
    label: 'Payment requested in gift cards',
    pattern: /\bgift ?cards?\b/i,
    negatable: true,
    categories: 'all',
  },
  {
    id: 'pressure-to-act',
    label: 'Pressure to pay or act quickly',
    pattern:
      /\bwithin \d+ (?:hours|hrs|days)\b|\bonly \d+ (?:slots|spots|places|seats)\b|\blimited (?:slots|spots|places)\b|\bact now\b|\bslots? remain/i,
    negatable: false,
    categories: 'all',
  },
  {
    id: 'messaging-app',
    label: 'Contact or payment handled over a messaging app',
    pattern: /\b(whatsapp|telegram)\b/i,
    negatable: false,
    categories: 'all',
  },
  {
    id: 'pay-to-guarantee',
    label: 'Payment to guarantee an outcome',
    pattern:
      /\bguarantee[sd]?\b[^.]{0,40}\b(review|admission|approval|visa|job|selection|slot|place)\b/i,
    negatable: true,
    categories: 'all',
  },
  {
    id: 'advises-not-to-pay',
    label: 'A source advises not to pay',
    pattern: /\b(do not|don't|never) (pay|send money)\b/i,
    negatable: false,
    categories: 'all',
  },
  {
    id: 'scam-allegation',
    label: 'Described as a scam, fraud or warning sign',
    pattern: /\b(scam|fraud(?:ulent)?|phishing|impersonat\w+|warning sign)\b/i,
    negatable: true,
    categories: 'all',
  },
  {
    id: 'late-salaries',
    label: 'Reports of late or unpaid salaries',
    pattern:
      /\b(late|delayed|unpaid) (salar(?:y|ies)|wages)\b|\bsalar(?:y|ies) (?:were |was )?(?:paid )?(late|delayed)\b|\bsalary delays\b|\bpaid late\b/i,
    negatable: true,
    categories: ['company', 'opportunity'],
  },
  {
    id: 'fee-before-viewing',
    label: 'Fee requested before a viewing or inspection',
    pattern: /\b(inspection|viewing) fee\b|\bpay before (viewing|inspection)\b/i,
    negatable: true,
    categories: ['property'],
  },
  {
    id: 'unrealistic-returns',
    label: 'Promises of guaranteed or unusually high returns',
    pattern: /\bguaranteed (returns?|profits?)\b|\b\d{2,3}% (monthly|weekly|daily) returns?\b/i,
    negatable: true,
    categories: 'all',
  },
];

export function detectWarnings(sentence: string, category: string): WarningDefinition[] {
  return WARNING_SIGNS.filter((w) => {
    if (w.categories !== 'all' && !w.categories.includes(category)) return false;
    const m = w.pattern.exec(sentence);
    if (!m) return false;
    return !(w.negatable && negatedBefore(sentence, m.index));
  });
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
