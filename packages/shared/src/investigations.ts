import { z } from 'zod';

// ---------------------------------------------------------------------------
// Category registry
// ---------------------------------------------------------------------------

export interface InvestigationCategoryDefinition {
  key: string;
  label: string;
  description: string;
  /** Example subjects shown as hints in the UI. */
  examples: string[];
  /** Whether research usually depends on a country (e.g. property, jobs). */
  regionSensitive: boolean;
}

/**
 * Investigation categories. Adding a category is a configuration change: append an entry here.
 * The research engine is shared by all categories; category-specific behaviour (query templates,
 * extraction schemas) is keyed by `key` and added in later milestones.
 */
export const INVESTIGATION_CATEGORIES = [
  {
    key: 'company',
    label: 'Company',
    description: 'Research a business before working with, joining or partnering with it.',
    examples: ['Acme Technologies Ltd', 'A logistics startup in Lagos'],
    regionSensitive: true,
  },
  {
    key: 'product',
    label: 'Product',
    description: 'Evaluate a product, its specifications, pricing and reputation.',
    examples: ['A 14-inch laptop for software development'],
    regionSensitive: false,
  },
  {
    key: 'property',
    label: 'Property',
    description: 'Check a rental or sale listing, its location and the agent behind it.',
    examples: ['2-bedroom flat in Lekki Phase 1'],
    regionSensitive: true,
  },
  {
    key: 'opportunity',
    label: 'Job or opportunity',
    description: 'Verify a job offer, scholarship, grant or programme before applying or paying.',
    examples: ['A fully funded scholarship advertised on social media'],
    regionSensitive: true,
  },
  {
    key: 'service',
    label: 'Service provider',
    description: 'Assess a contractor, agency or online service before paying.',
    examples: ['A visa processing agency'],
    regionSensitive: true,
  },
  {
    key: 'general',
    label: 'General research or claim',
    description: 'Investigate any subject or check a claim against public evidence.',
    examples: ['Was this company really founded in 2015?'],
    regionSensitive: false,
  },
] as const satisfies readonly InvestigationCategoryDefinition[];

export type InvestigationCategory = (typeof INVESTIGATION_CATEGORIES)[number]['key'];

export const INVESTIGATION_CATEGORY_KEYS = INVESTIGATION_CATEGORIES.map((c) => c.key) as [
  InvestigationCategory,
  ...InvestigationCategory[],
];

export function getCategory(key: string): InvestigationCategoryDefinition | undefined {
  return INVESTIGATION_CATEGORIES.find((c) => c.key === key);
}

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const INVESTIGATION_MODES = ['INVESTIGATE', 'COMPARE', 'VERIFY'] as const;
export type InvestigationMode = (typeof INVESTIGATION_MODES)[number];

export const INVESTIGATION_STATUSES = [
  'DRAFT',
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
] as const;
export type InvestigationStatus = (typeof INVESTIGATION_STATUSES)[number];

export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const SOURCE_STATUSES = ['DISCOVERED', 'RETRIEVED', 'FAILED', 'SKIPPED'] as const;
export type SourceStatus = (typeof SOURCE_STATUSES)[number];

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

let regionNames: Intl.DisplayNames | null = null;

/** Codes that Intl can name but that are not assigned ISO 3166-1 countries. */
const NON_COUNTRY_CODES = new Set(['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'XK']);

/** True for assigned ISO 3166-1 alpha-2 country codes (e.g. "NG", "US"). */
export function isAssignedCountryCode(code: string): boolean {
  if (!/^[A-Z]{2}$/.test(code) || NON_COUNTRY_CODES.has(code)) return false;
  regionNames ??= new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  try {
    const name = regionNames.of(code);
    return typeof name === 'string' && name !== code && name !== 'Unknown Region';
  } catch {
    return false;
  }
}

export const regionSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isAssignedCountryCode, 'Region must be an ISO 3166-1 alpha-2 country code, e.g. NG');

export const languageSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/, 'Language must be a BCP 47 tag, e.g. en or en-GB');

export const INVESTIGATION_LIMITS = {
  titleMax: 140,
  descriptionMax: 2000,
  queryMin: 3,
  queryMax: 500,
  urlMax: 2048,
} as const;

export const createInvestigationSchema = z.object({
  workspaceId: z.string().uuid(),
  title: z.string().trim().min(3).max(INVESTIGATION_LIMITS.titleMax),
  description: z.string().trim().max(INVESTIGATION_LIMITS.descriptionMax).optional(),
  category: z.enum(INVESTIGATION_CATEGORY_KEYS),
  mode: z.enum(INVESTIGATION_MODES).default('INVESTIGATE'),
  query: z.string().trim().min(INVESTIGATION_LIMITS.queryMin).max(INVESTIGATION_LIMITS.queryMax),
  subjectUrl: z.string().trim().url().max(INVESTIGATION_LIMITS.urlMax).optional(),
  region: regionSchema.optional(),
  language: languageSchema.optional(),
});
export type CreateInvestigationInput = z.input<typeof createInvestigationSchema>;

// ---------------------------------------------------------------------------
// Provider modes
// ---------------------------------------------------------------------------

/** Data provider actually used for a run. */
export const PROVIDER_MODES = ['LIVE', 'DEMO'] as const;
export type ProviderMode = (typeof PROVIDER_MODES)[number];

/** What a user may request when starting a run. AUTO prefers LIVE and falls back to DEMO. */
export const REQUESTED_PROVIDER_MODES = ['AUTO', 'LIVE', 'DEMO'] as const;
export type RequestedProviderMode = (typeof REQUESTED_PROVIDER_MODES)[number];

/** System-level provider availability. */
export const PROVIDER_STATES = ['LIVE', 'DEMO', 'DISABLED'] as const;
export type ProviderState = (typeof PROVIDER_STATES)[number];

// ---------------------------------------------------------------------------
// API views
// ---------------------------------------------------------------------------

export interface InvestigationView {
  id: string;
  workspaceId: string;
  createdById: string;
  title: string;
  description: string | null;
  category: string;
  mode: InvestigationMode;
  query: string;
  subjectUrl: string | null;
  region: string | null;
  language: string | null;
  status: InvestigationStatus;
  providerMode: ProviderMode | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface ResearchJobView {
  id: string;
  status: JobStatus;
  providerMode: ProviderMode;
  progress: number;
  stage: string;
  attempts: number;
  maxAttempts: number;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface InvestigationStatusView {
  investigationId: string;
  status: InvestigationStatus;
  providerMode: ProviderMode | null;
  job: ResearchJobView | null;
  counts: { searchQueries: number; sources: number; sourcesRetrieved: number };
}

export interface SourceView {
  id: string;
  title: string;
  url: string;
  finalUrl: string | null;
  domain: string;
  snippet: string | null;
  searchPosition: number | null;
  status: SourceStatus;
  providerMode: ProviderMode;
  /** Heuristic classification (see SOURCE_TYPES). */
  sourceType: string;
  relevanceScore: number | null;
  contentLength: number;
  contentTruncated: boolean;
  contentHash: string | null;
  reused: boolean;
  failureReason: string | null;
  retrievedAt: string | null;
  createdAt: string;
}

export interface SourceDetailView extends SourceView {
  /** Untrusted third-party Markdown. Sanitise before rendering. */
  contentMarkdown: string | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
