import type { FindingStatus, InvestigationStatus, ProviderMode } from '@duewise/shared';
import { Badge } from '@/components/ui/primitives';
import {
  FINDING_STATUS_TONE,
  findingStatusLabel,
  INVESTIGATION_STATUS,
  sourceTypeLabel,
} from '@/lib/format';

export function FindingStatusBadge({ status }: { status: FindingStatus }) {
  return <Badge tone={FINDING_STATUS_TONE[status]}>{findingStatusLabel(status)}</Badge>;
}

export function InvestigationStatusBadge({ status }: { status: InvestigationStatus }) {
  const s = INVESTIGATION_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function ProviderBadge({ mode }: { mode: ProviderMode | null }) {
  if (!mode) return null;
  return mode === 'LIVE' ? (
    <Badge tone="accent" title="Collected from the live web">
      Live data
    </Badge>
  ) : (
    <Badge tone="warning" title="Pre-collected demo dataset (fictional subjects)">
      Demo data
    </Badge>
  );
}

export function SourceTypeBadge({ type }: { type: string }) {
  return <Badge>{sourceTypeLabel(type)}</Badge>;
}

/** Evidence-quality meter. Deliberately not shown as a percentage to avoid implying probability. */
export function ConfidenceMeter({ value }: { value: number }) {
  const level = value >= 0.7 ? 'Strong' : value >= 0.45 ? 'Moderate' : value > 0 ? 'Weak' : 'None';
  const bars = value >= 0.7 ? 3 : value >= 0.45 ? 2 : value > 0 ? 1 : 0;
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs text-muted"
      title={`Evidence quality ${value.toFixed(2)} (internal score, not a probability)`}
    >
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={`h-2.5 w-1.5 rounded-sm ${i <= bars ? 'bg-accent' : 'bg-border'}`}
          />
        ))}
      </span>
      {level} evidence
    </span>
  );
}
