import type { ExtractedValue } from '@duewise/shared';

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const CURRENCY_CODES: Record<string, string> = {
  $: 'USD',
  US$: 'USD',
  USD: 'USD',
  DOLLAR: 'USD',
  DOLLARS: 'USD',
  '₦': 'NGN',
  NGN: 'NGN',
  NAIRA: 'NGN',
  '€': 'EUR',
  EUR: 'EUR',
  EUROS: 'EUR',
  '£': 'GBP',
  GBP: 'GBP',
  POUNDS: 'GBP',
  KES: 'KES',
  KSH: 'KES',
  GHS: 'GHS',
  ZAR: 'ZAR',
};

const MULTIPLIERS: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  bn: 1e9,
  billion: 1e9,
};

const PREFIX_MONEY =
  /(US\$|USD|NGN|₦|EUR|€|GBP|£|KES|KSh|GHS|ZAR|\$)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s?(k|m|bn|million|thousand|billion)\b)?/gi;
const SUFFIX_MONEY =
  /\b(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s?(million|thousand|billion)?\s?(USD|NGN|EUR|GBP|KES|GHS|ZAR|dollars|naira|euros|pounds)\b/gi;

export interface MoneyMatch {
  amount: number;
  currency: string;
  index: number;
}

function toAmount(whole: string, cents: string | undefined, mult: string | undefined): number {
  const base = Number(whole.replace(/,/g, '')) + (cents ? Number(`0.${cents}`) : 0);
  return Math.round(base * (mult ? (MULTIPLIERS[mult.toLowerCase()] ?? 1) : 1) * 100) / 100;
}

export function findMoney(sentence: string): MoneyMatch[] {
  const found: MoneyMatch[] = [];
  for (const m of sentence.matchAll(PREFIX_MONEY)) {
    const currency = CURRENCY_CODES[m[1]!.toUpperCase()] ?? CURRENCY_CODES[m[1]!];
    if (!currency) continue;
    found.push({ amount: toAmount(m[2]!, m[3], m[4]), currency, index: m.index ?? 0 });
  }
  for (const m of sentence.matchAll(SUFFIX_MONEY)) {
    const currency = CURRENCY_CODES[m[4]!.toUpperCase()];
    if (!currency) continue;
    const index = m.index ?? 0;
    if (found.some((f) => Math.abs(f.index - index) < 6)) continue;
    found.push({ amount: toAmount(m[1]!, m[2], m[3]), currency, index });
  }
  return found.filter((f) => f.amount > 0).sort((a, b) => a.index - b.index);
}

const MONTHS =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const DATE_PATTERN = new RegExp(
  `(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS})\\.?(?:,?\\s+(\\d{4}))?|(${MONTHS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`,
  'i',
);

/** Normalises "31 Jan", "January 31, 2026" etc. to "31 January[ 2026]". */
export function parseDate(text: string): string | null {
  const m = DATE_PATTERN.exec(text);
  if (!m) return null;
  const day = Number(m[1] ?? m[5]);
  const monthText = (m[2] ?? m[4] ?? '').toLowerCase();
  const year = m[3] ?? m[6];
  const month = MONTH_NAMES.find((name) => name.toLowerCase().startsWith(monthText.slice(0, 3)));
  if (!month || day < 1 || day > 31) return null;
  return `${day} ${month}${year ? ` ${year}` : ''}`;
}

export function normaliseText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Comparison and display
// ---------------------------------------------------------------------------

function within(a: number, b: number, relative: number): boolean {
  if (a === b) return true;
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)) <= relative;
}

/** Whether two observations describe the same value (with kind-specific tolerance). */
export function valuesAgree(a: ExtractedValue, b: ExtractedValue): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'year':
      return a.year === (b as typeof a).year;
    case 'money': {
      const o = b as typeof a;
      return a.currency === o.currency && within(a.amount, o.amount, 0.01);
    }
    case 'fee': {
      const o = b as typeof a;
      if (a.none || o.none) return a.none === o.none;
      return a.currency === o.currency && within(a.amount, o.amount, 0.01);
    }
    case 'rating':
      return Math.abs(a.outOf5 - (b as typeof a).outOf5) <= 0.15;
    case 'hours':
      return within(a.hours, (b as typeof a).hours, 0.1);
    case 'weight':
      return within(a.kg, (b as typeof a).kg, 0.05);
    case 'storage':
      return a.gb === (b as typeof a).gb;
    case 'count':
      return a.count === (b as typeof a).count;
    case 'text': {
      const x = normaliseText(a.text);
      const y = normaliseText((b as typeof a).text);
      return x === y || (Math.min(x.length, y.length) >= 6 && (x.includes(y) || y.includes(x)));
    }
    case 'date': {
      const [dx, mx] = a.text.split(' ');
      const [dy, my] = (b as typeof a).text.split(' ');
      return dx === dy && mx === my;
    }
    case 'flag':
      return a.value === (b as typeof a).value;
  }
}

export function displayValue(v: ExtractedValue): string {
  switch (v.kind) {
    case 'year':
      return String(v.year);
    case 'money':
      return `${v.currency} ${formatNumber(v.amount)}`;
    case 'fee':
      return v.none ? 'No fee' : `${v.currency} ${formatNumber(v.amount)}`;
    case 'rating':
      return `${v.outOf5}/5`;
    case 'hours':
      return `${v.qualifier ? 'up to ' : ''}${formatNumber(v.hours)} hours`;
    case 'weight':
      return `${formatNumber(v.kg)} kg`;
    case 'storage':
      return v.gb >= 1024 && v.gb % 1024 === 0 ? `${v.gb / 1024} TB` : `${v.gb} GB`;
    case 'count':
      return String(v.count);
    case 'text':
    case 'date':
      return v.text;
    case 'flag':
      return v.value ? 'Yes' : 'No';
  }
}

/** Numeric view used for ranges and comparisons; null when not meaningfully numeric. */
export function numericValue(v: ExtractedValue): number | null {
  switch (v.kind) {
    case 'year':
      return v.year;
    case 'money':
      return v.amount;
    case 'fee':
      return v.none ? 0 : v.amount;
    case 'rating':
      return v.outOf5;
    case 'hours':
      return v.hours;
    case 'weight':
      return v.kg;
    case 'storage':
      return v.gb;
    case 'count':
      return v.count;
    default:
      return null;
  }
}

/** Currency (or unit family) that must match for numbers to be comparable. */
export function unitOf(v: ExtractedValue): string {
  if (v.kind === 'money') return v.currency;
  if (v.kind === 'fee') return v.none ? 'any' : v.currency;
  return v.kind;
}

function formatNumber(n: number): string {
  return Number.isInteger(n)
    ? n.toLocaleString('en-US')
    : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
