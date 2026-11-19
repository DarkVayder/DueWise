import type { InvestigationMode, ProviderMode } from './investigations';

// ---------------------------------------------------------------------------
// Statuses and source types
// ---------------------------------------------------------------------------

export const FINDING_STATUSES = [
  'SUPPORTED',
  'CONTRADICTED',
  'PARTIALLY_SUPPORTED',
  'INSUFFICIENT_EVIDENCE',
  'CONFLICTING_EVIDENCE',
] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export const FINDING_STATUS_LABELS: Record<FindingStatus, string> = {
  SUPPORTED: 'Supported',
  CONTRADICTED: 'Contradicted',
  PARTIALLY_SUPPORTED: 'Partially supported',
  INSUFFICIENT_EVIDENCE: 'Insufficient evidence',
  CONFLICTING_EVIDENCE: 'Conflicting evidence',
};

/** fact = extracted attribute, claim = the user's claim (VERIFY), warning = risk signal, gap = expected but not found. */
export const FINDING_KINDS = ['fact', 'claim', 'warning', 'gap'] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

export const EVIDENCE_RELATIONSHIPS = ['SUPPORTS', 'CONTRADICTS', 'MENTIONS'] as const;
export type EvidenceRelationship = (typeof EVIDENCE_RELATIONSHIPS)[number];

/**
 * Heuristic source classification from domain, path and title. It is a ranking aid, not a
 * statement about the source's trustworthiness, and can be wrong (e.g. lookalike domains).
 */
export const SOURCE_TYPES = [
  'registry',
  'government',
  'subject_domain',
  'news',
  'reviews',
  'marketplace',
  'forum',
  'other',
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  registry: 'Business registry',
  government: 'Government website',
  subject_domain: "Website using the subject's name",
  news: 'News or editorial',
  reviews: 'Reviews',
  marketplace: 'Marketplace or retailer',
  forum: 'Forum or social',
  other: 'Other website',
};

// ---------------------------------------------------------------------------
// Extraction field registry
// ---------------------------------------------------------------------------

export type ValueKind =
  | 'year'
  | 'money'
  | 'fee'
  | 'rating'
  | 'hours'
  | 'weight'
  | 'storage'
  | 'count'
  | 'text'
  | 'date'
  | 'flag';

/**
 * How multiple observed values are combined:
 * - single: one true value expected; disagreement is a conflict
 * - range:  values legitimately vary (prices, ratings); reported as a range
 * - set:    several values can all be true (funding rounds)
 */
export type Aggregation = 'single' | 'range' | 'set';

export interface ExtractionFieldDefinition {
  key: string;
  label: string;
  kind: ValueKind;
  aggregation: Aggregation;
  /** Categories whose sources are scanned for this field. */
  categories: readonly string[];
  /** Categories in which a missing value is reported as a gap. */
  expectedIn: readonly string[];
  /** For comparisons: which direction is generally preferable, if any. */
  better?: 'higher' | 'lower';
  /** Caveat shown with findings for this field. */
  note?: string;
}

const ALL = ['company', 'product', 'property', 'opportunity', 'service', 'general'] as const;

export const EXTRACTION_FIELDS = [
  {
    key: 'foundedYear',
    label: 'Founding year',
    kind: 'year',
    aggregation: 'single',
    categories: ['company', 'service', 'general'],
    expectedIn: ['company'],
    note: 'Founding, launch and legal incorporation dates can legitimately differ.',
  },
  {
    key: 'registrationNumber',
    label: 'Registration number',
    kind: 'text',
    aggregation: 'single',
    categories: ['company', 'service', 'general'],
    expectedIn: ['company'],
  },
  {
    key: 'companyStatus',
    label: 'Registration status',
    kind: 'text',
    aggregation: 'single',
    categories: ['company', 'service', 'general'],
    expectedIn: ['company'],
  },
  {
    key: 'address',
    label: 'Stated address',
    kind: 'text',
    aggregation: 'single',
    categories: ['company', 'service', 'property', 'general'],
    expectedIn: [],
  },
  {
    key: 'fundingRaised',
    label: 'Funding raised',
    kind: 'money',
    aggregation: 'set',
    categories: ['company', 'general'],
    expectedIn: [],
  },
  {
    key: 'price',
    label: 'Price',
    kind: 'money',
    aggregation: 'range',
    categories: ['product', 'property', 'service'],
    expectedIn: ['product', 'property'],
    better: 'lower',
    note: 'Prices vary by seller, configuration and date.',
  },
  {
    key: 'rating',
    label: 'Rating (out of 5)',
    kind: 'rating',
    aggregation: 'range',
    categories: ['company', 'product', 'service', 'property'],
    expectedIn: ['product'],
    better: 'higher',
    note: 'Ratings from different platforms use different audiences and methods.',
  },
  {
    key: 'batteryLife',
    label: 'Battery life',
    kind: 'hours',
    aggregation: 'single',
    categories: ['product'],
    expectedIn: [],
    better: 'higher',
    note: 'Manufacturer figures are usually best-case ("up to"); independent tests often differ.',
  },
  {
    key: 'weight',
    label: 'Weight',
    kind: 'weight',
    aggregation: 'single',
    categories: ['product'],
    expectedIn: [],
    better: 'lower',
  },
  {
    key: 'memory',
    label: 'Memory (RAM)',
    kind: 'storage',
    aggregation: 'single',
    categories: ['product'],
    expectedIn: [],
    better: 'higher',
  },
  {
    key: 'storage',
    label: 'Storage',
    kind: 'storage',
    aggregation: 'single',
    categories: ['product'],
    expectedIn: [],
    better: 'higher',
  },
  {
    key: 'bedrooms',
    label: 'Bedrooms',
    kind: 'count',
    aggregation: 'single',
    categories: ['property'],
    expectedIn: [],
  },
  {
    key: 'applicationFee',
    label: 'Fee charged to applicants',
    kind: 'fee',
    aggregation: 'single',
    categories: ['opportunity', 'property', 'service'],
    expectedIn: ['opportunity'],
    better: 'lower',
  },
  {
    key: 'deadline',
    label: 'Deadline',
    kind: 'date',
    aggregation: 'single',
    categories: ['opportunity'],
    expectedIn: ['opportunity'],
  },
  {
    key: 'fullyFunded',
    label: 'Fully funded',
    kind: 'flag',
    aggregation: 'single',
    categories: ['opportunity'],
    expectedIn: [],
  },
] as const satisfies readonly ExtractionFieldDefinition[];

export type ExtractionFieldKey = (typeof EXTRACTION_FIELDS)[number]['key'];

export function getField(key: string): ExtractionFieldDefinition | undefined {
  return EXTRACTION_FIELDS.find((f) => f.key === key);
}

export function fieldsForCategory(category: string): ExtractionFieldDefinition[] {
  return EXTRACTION_FIELDS.filter((f) => (f.categories as readonly string[]).includes(category));
}

export const ALL_CATEGORIES = ALL;

// ---------------------------------------------------------------------------
// Normalised values
// ---------------------------------------------------------------------------

export type ExtractedValue =
  | { kind: 'year'; year: number }
  | { kind: 'money'; amount: number; currency: string }
  | { kind: 'fee'; none: true }
  | { kind: 'fee'; none: false; amount: number; currency: string }
  | { kind: 'rating'; outOf5: number; raw: string }
  | { kind: 'hours'; hours: number; qualifier: 'up to' | null }
  | { kind: 'weight'; kg: number }
  | { kind: 'storage'; gb: number }
  | { kind: 'count'; count: number }
  | { kind: 'text'; text: string }
  | { kind: 'date'; text: string }
  | { kind: 'flag'; value: boolean };

// ---------------------------------------------------------------------------
// API views
// ---------------------------------------------------------------------------

export interface FindingSourceView {
  sourceId: string;
  title: string;
  url: string;
  domain: string;
  sourceType: SourceType;
  relationship: EvidenceRelationship;
  /** Untrusted text quoted from the source. */
  excerpt: string;
  value: ExtractedValue | null;
}

export interface FindingView {
  id: string;
  fieldKey: string;
  label: string;
  kind: FindingKind;
  claim: string;
  explanation: string;
  status: FindingStatus;
  confidence: number;
  value: unknown;
  extractedAt: string;
  sources: FindingSourceView[];
}

export interface AnalysisView {
  investigationId: string;
  mode: InvestigationMode;
  providerMode: ProviderMode | null;
  findingsByStatus: Record<FindingStatus, number>;
  sourcesByType: Partial<Record<SourceType, number>>;
  sources: { total: number; retrieved: number; failed: number; independentDomains: number };
  coverage: { expected: string[]; found: string[]; missing: string[] };
  /** Conflicts, contradictions and warning signs that deserve the reader's attention. */
  attention: Array<{ findingId: string; status: FindingStatus; kind: FindingKind; claim: string }>;
  limitations: string[];
  method: string;
}

export interface ReportSourceEntry {
  ref: number;
  sourceId: string;
  title: string;
  url: string;
  domain: string;
  sourceType: SourceType;
  status: string;
  retrievedAt: string | null;
}

export interface ReportFindingEntry {
  findingId: string;
  label: string;
  kind: FindingKind;
  claim: string;
  status: FindingStatus;
  confidence: number;
  explanation: string;
  /** Source reference numbers (see `sources`), split by relationship. */
  supports: number[];
  contradicts: number[];
  mentions: number[];
}

export interface ReportContent {
  title: string;
  question: string;
  category: string;
  mode: InvestigationMode;
  providerMode: ProviderMode | null;
  region: string | null;
  generatedAt: string;
  summary: {
    headline: string;
    findingsByStatus: Record<FindingStatus, number>;
    sourcesRetrieved: number;
    independentDomains: number;
  };
  claimAssessment: ReportFindingEntry | null;
  keyFindings: ReportFindingEntry[];
  conflicts: ReportFindingEntry[];
  warnings: ReportFindingEntry[];
  gaps: ReportFindingEntry[];
  sources: ReportSourceEntry[];
  limitations: string[];
  methodology: string[];
  disclaimer: string;
}

export interface ReportView {
  id: string;
  investigationId: string;
  version: number;
  createdAt: string;
  content: ReportContent;
  markdown: string;
}

export interface ComparisonCell {
  investigationId: string;
  display: string | null;
  numeric: number | null;
  status: FindingStatus;
  confidence: number;
  findingId: string | null;
  sourceIds: string[];
  isBest: boolean;
}

export interface ComparisonRow {
  fieldKey: string;
  label: string;
  better: 'higher' | 'lower' | null;
  note: string | null;
  cells: ComparisonCell[];
}

export interface ComparisonResult {
  rows: ComparisonRow[];
  tradeOffs: Array<{
    investigationId: string;
    label: string;
    strengths: string[];
    weaknesses: string[];
    unknowns: string[];
  }>;
  notes: string[];
}

export interface ComparisonView {
  id: string;
  investigationId: string;
  title: string;
  options: Array<{ investigationId: string; label: string }>;
  criteria: string[];
  result: ComparisonResult;
  createdAt: string;
}

export interface ReportSummaryView {
  reportId: string;
  investigationId: string;
  title: string;
  category: string;
  version: number;
  createdAt: string;
  headline: string;
  providerMode: ProviderMode | null;
  findingsByStatus: Record<FindingStatus, number>;
}

export const EXPORT_FORMATS = ['pdf', 'markdown'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
