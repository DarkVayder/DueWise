import type { ProviderState } from './investigations';

export interface LiveProviderHealth {
  provider: 'oxylabs';
  /** API key present in the backend environment. */
  configured: boolean;
  /** Global kill switch (OXYLABS_LIVE_ENABLED). */
  enabled: boolean;
  /** Set automatically on authentication failure or exhausted quota. */
  autoDisabled: boolean;
  disabledReason: string | null;
  /** True when a LIVE run would be accepted right now (ignoring per-user limits). */
  available: boolean;
  usage: UsageCounters;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
}

export interface UsageCounters {
  requestsToday: number;
  requestsTotal: number;
  limitPerDay: number;
  limitTotal: number;
}

export interface ProvidersHealth {
  /** What an AUTO run would use for a subject without a demo dataset. */
  state: ProviderState;
  live: LiveProviderHealth;
  demo: { available: true; datasets: DemoDatasetSummary[] };
}

export interface DemoDatasetSummary {
  id: string;
  title: string;
  category: string;
  /** "synthetic" = fictional sample data; "captured" = recorded from a real live run. */
  provenance: 'synthetic' | 'captured';
  /** A query that will match this dataset. */
  sampleQuery: string;
}

export interface UsageSummary {
  workspaceId: string;
  live: {
    searchesThisMonth: number;
    scrapesThisMonth: number;
    blockedThisMonth: number;
    runsToday: number;
    runsPerUserPerDay: number;
  };
  demo: { runsThisMonth: number };
  global: UsageCounters;
}

export interface UsageRecordView {
  id: string;
  provider: string;
  operation: 'SEARCH' | 'SCRAPE';
  status: 'RESERVED' | 'SUCCEEDED' | 'FAILED' | 'BLOCKED';
  units: number;
  httpStatus: number | null;
  investigationId: string | null;
  createdAt: string;
}
