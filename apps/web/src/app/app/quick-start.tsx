'use client';

import { useActionState } from 'react';
import { INVESTIGATION_CATEGORIES, type RequestedProviderMode } from '@duewise/shared';
import { Button } from '@/components/ui/button';
import { Alert, Select, Textarea } from '@/components/ui/primitives';
import { quickStart, type FormState } from './investigations/actions';

export function QuickStart({
  workspaceId,
  defaultRegion,
  defaultProviderMode,
}: {
  workspaceId: string;
  defaultRegion: string | null;
  defaultProviderMode: RequestedProviderMode;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(quickStart, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="providerMode" value={defaultProviderMode} />
      {defaultRegion && <input type="hidden" name="region" value={defaultRegion} />}
      <label htmlFor="quick-query" className="sr-only">
        What do you want to check?
      </label>
      <Textarea
        id="quick-query"
        name="query"
        required
        minLength={3}
        maxLength={500}
        rows={2}
        placeholder="e.g. Is Northwind Analytics a legitimate employer? · Lumen 14 laptop battery life"
        className="text-base"
      />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="quick-category" className="sr-only">
          Category
        </label>
        <Select id="quick-category" name="category" defaultValue="general" className="w-auto">
          {INVESTIGATION_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </Select>
        <Button type="submit" disabled={pending}>
          {pending ? 'Starting research…' : 'Investigate'}
        </Button>
        <span className="text-xs text-muted">
          Uses {defaultProviderMode === 'DEMO' ? 'demo data' : 'live research when available'}
          {defaultRegion ? ` · focused on ${defaultRegion}` : ''}. Change in Settings.
        </span>
      </div>
      {state.error && <Alert>{state.error}</Alert>}
    </form>
  );
}
