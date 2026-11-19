'use client';

import { useActionState, useState } from 'react';
import type { RequestedProviderMode } from '@duewise/shared';
import { Button } from '@/components/ui/button';
import { Alert, Select } from '@/components/ui/primitives';
import { bffDownload } from '@/lib/client-api';
import { deleteInvestigation, runInvestigation, type FormState } from '../actions';

export function RunControls({
  id,
  label,
  defaultMode,
  liveAvailable,
}: {
  id: string;
  label: string;
  defaultMode: RequestedProviderMode;
  liveAvailable: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(runInvestigation, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="run-mode" className="sr-only">
        Data source
      </label>
      <Select
        id="run-mode"
        name="providerMode"
        defaultValue={defaultMode}
        className="h-9 w-auto text-sm"
      >
        <option value="AUTO">Automatic</option>
        <option value="LIVE" disabled={!liveAvailable}>
          Live{liveAvailable ? '' : ' (unavailable)'}
        </option>
        <option value="DEMO">Demo data</option>
      </Select>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? 'Starting…' : label}
      </Button>
      {state.error && <Alert className="w-full">{state.error}</Alert>}
    </form>
  );
}

export function DeleteInvestigation({ id }: { id: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteInvestigation, {});
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>
        Delete
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <span className="text-sm text-danger">Delete this investigation and its reports?</span>
      <Button type="submit" size="sm" className="bg-danger text-white" disabled={pending}>
        {pending ? 'Deleting…' : 'Delete permanently'}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Cancel
      </Button>
      {state.error && <Alert className="w-full">{state.error}</Alert>}
    </form>
  );
}

export function ExportButtons({ id, version }: { id: string; version: number }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const download = async (format: 'pdf' | 'markdown') => {
    setBusy(format);
    setError(null);
    try {
      await bffDownload(
        `investigations/${id}/export`,
        { format, version },
        `duewise-report.${format === 'pdf' ? 'pdf' : 'md'}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" onClick={() => download('pdf')} disabled={busy !== null}>
        {busy === 'pdf' ? 'Preparing PDF…' : 'Export PDF'}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => download('markdown')}
        disabled={busy !== null}
      >
        {busy === 'markdown' ? 'Preparing…' : 'Markdown'}
      </Button>
      {error && <Alert className="w-full">{error}</Alert>}
    </div>
  );
}
