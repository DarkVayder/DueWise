'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { InvestigationStatusView } from '@duewise/shared';
import { Alert, ProgressBar } from '@/components/ui/primitives';
import { bff } from '@/lib/client-api';
import { STAGE_LABELS } from '@/lib/format';

/**
 * Live research progress. State lives on the server (ResearchJob), so refreshing the page or
 * coming back later shows the same progress; this component only polls while work is active.
 */
export function ResearchProgress({ initial }: { initial: InvestigationStatusView }) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [pollError, setPollError] = useState<string | null>(null);
  const failures = useRef(0);
  const active = status.status === 'QUEUED' || status.status === 'RUNNING';

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const next = await bff<InvestigationStatusView>(
          `investigations/${initial.investigationId}/status`,
        );
        if (cancelled) return;
        failures.current = 0;
        setPollError(null);
        setStatus(next);
        if (next.status !== 'QUEUED' && next.status !== 'RUNNING') router.refresh();
      } catch {
        failures.current += 1;
        if (failures.current >= 3)
          setPollError('Lost contact with the server. Progress will resume automatically.');
      }
    }, 2_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, initial.investigationId, router]);

  if (!active) return null;
  const job = status.job;
  const stage = job ? (STAGE_LABELS[job.stage] ?? job.stage) : 'Waiting to start';

  return (
    <div className="rounded-lg border border-info/30 bg-info-soft p-4" aria-live="polite">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium text-foreground">
          {status.status === 'QUEUED' ? 'Queued' : 'Research in progress'} · {stage}
        </span>
        <span className="tabular-nums text-muted">
          {status.counts.sourcesRetrieved}/{status.counts.sources} sources read ·{' '}
          {job?.progress ?? 0}%
        </span>
      </div>
      <ProgressBar value={job?.progress ?? 0} label="Research progress" />
      {job && job.attempts > 1 && (
        <p className="mt-2 text-xs text-muted">
          Attempt {job.attempts} of {job.maxAttempts}
          {job.errorMessage ? ` · previous attempt: ${job.errorMessage}` : ''}
        </p>
      )}
      <p className="mt-2 text-xs text-muted">
        You can leave this page; research continues in the background.
      </p>
      {pollError && (
        <Alert tone="warning" className="mt-2">
          {pollError}
        </Alert>
      )}
    </div>
  );
}
