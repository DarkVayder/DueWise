import {
  FINDING_STATUS_LABELS,
  FindingStatus,
  getCategory,
  InvestigationStatus,
  SOURCE_TYPE_LABELS,
  SourceType,
} from '@duewise/shared';
import type { Tone } from '@/components/ui/primitives';

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : formatDate(iso);
}

export const categoryLabel = (key: string) => getCategory(key)?.label ?? key;

export const findingStatusLabel = (s: FindingStatus) => FINDING_STATUS_LABELS[s];

export const FINDING_STATUS_TONE: Record<FindingStatus, Tone> = {
  SUPPORTED: 'success',
  PARTIALLY_SUPPORTED: 'info',
  CONFLICTING_EVIDENCE: 'warning',
  CONTRADICTED: 'danger',
  INSUFFICIENT_EVIDENCE: 'neutral',
};

export const INVESTIGATION_STATUS: Record<InvestigationStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  QUEUED: { label: 'Queued', tone: 'info' },
  RUNNING: { label: 'Researching', tone: 'info' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

export const sourceTypeLabel = (t: string) =>
  SOURCE_TYPE_LABELS[t as SourceType] ?? 'Other website';

export const STAGE_LABELS: Record<string, string> = {
  queued: 'Waiting to start',
  starting: 'Starting',
  planning: 'Planning searches',
  searching: 'Searching the web',
  retrieving: 'Reading sources',
  analysing: 'Analysing evidence',
  finalising: 'Writing the report',
  completed: 'Completed',
  failed: 'Failed',
  'waiting to retry': 'Waiting to retry',
  recovered: 'Resuming',
};

export function countryName(code: string | null | undefined): string {
  if (!code) return 'Global';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Assigned ISO country codes with names, for country pickers. */
export function countryOptions(): Array<{ code: string; name: string }> {
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const out: Array<{ code: string; name: string }> = [];
  const exclude = new Set(['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'XK']);
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (exclude.has(code)) continue;
      const name = names.of(code);
      if (name && name !== code && name !== 'Unknown Region') out.push({ code, name });
    }
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}
