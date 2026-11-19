'use client';

import { useActionState, useState } from 'react';
import {
  INVESTIGATION_CATEGORIES,
  INVESTIGATION_LIMITS,
  type UserPreferences,
} from '@duewise/shared';
import { Button } from '@/components/ui/button';
import { Alert, Card, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import { createInvestigation, type FormState } from '../actions';

const MODES = [
  { value: 'INVESTIGATE', label: 'Investigate', help: 'Research a subject broadly.' },
  {
    value: 'VERIFY',
    label: 'Verify a claim',
    help: 'Check a specific statement, e.g. "founded in 2015".',
  },
  {
    value: 'COMPARE',
    label: 'Compare',
    help: 'Research one option now; compare it with others later.',
  },
] as const;

export function NewInvestigationForm({
  workspaceId,
  initialCategory,
  preferences,
  liveAvailable,
  liveReason,
  samples,
  countries,
}: {
  workspaceId: string;
  initialCategory: string;
  preferences: UserPreferences;
  liveAvailable: boolean;
  liveReason: string | null;
  samples: Array<{ category: string; query: string }>;
  countries: Array<{ code: string; name: string }>;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createInvestigation, {});
  const [category, setCategory] = useState(initialCategory);
  const [mode, setMode] = useState<string>('INVESTIGATE');
  const definition = INVESTIGATION_CATEGORIES.find((c) => c.key === category);
  const sample = samples.find((s) => s.category === category);
  const err = (k: string) => state.fieldErrors?.[k];

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <Card className="space-y-5 p-5">
        <fieldset>
          <legend className="text-sm font-medium">Category</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {INVESTIGATION_CATEGORIES.map((c) => (
              <label
                key={c.key}
                className={cn(
                  'cursor-pointer rounded-md border px-3 py-2 text-sm',
                  category === c.key
                    ? 'border-accent bg-accent-soft'
                    : 'border-border hover:bg-surface-muted',
                )}
              >
                <input
                  type="radio"
                  name="category"
                  value={c.key}
                  checked={category === c.key}
                  onChange={() => setCategory(c.key)}
                  className="sr-only"
                />
                <span className="font-medium">{c.label}</span>
              </label>
            ))}
          </div>
          {definition && <p className="mt-2 text-xs text-muted">{definition.description}</p>}
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Mode</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {MODES.map((m) => (
              <label
                key={m.value}
                className={cn(
                  'cursor-pointer rounded-md border px-3 py-2 text-sm',
                  mode === m.value
                    ? 'border-accent bg-accent-soft'
                    : 'border-border hover:bg-surface-muted',
                )}
              >
                <input
                  type="radio"
                  name="mode"
                  value={m.value}
                  checked={mode === m.value}
                  onChange={() => setMode(m.value)}
                  className="sr-only"
                />
                <span className="font-medium">{m.label}</span>
                <span className="mt-0.5 block text-xs text-muted">{m.help}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Title" htmlFor="title" hint={err('title')}>
          <Input
            id="title"
            name="title"
            required
            minLength={3}
            maxLength={INVESTIGATION_LIMITS.titleMax}
            placeholder="e.g. Should I accept the offer from Northwind Analytics?"
            aria-invalid={Boolean(err('title'))}
          />
        </Field>

        <Field
          label={mode === 'VERIFY' ? 'Claim to check' : 'Subject or question'}
          htmlFor="query"
          hint={
            err('query') ??
            (mode === 'VERIFY'
              ? 'State the claim plainly, e.g. "Was Northwind Analytics founded in 2015?"'
              : `Name the subject clearly. ${sample ? `Demo example: "${sample.query}"` : ''}`)
          }
        >
          <Textarea
            id="query"
            name="query"
            required
            minLength={INVESTIGATION_LIMITS.queryMin}
            maxLength={INVESTIGATION_LIMITS.queryMax}
            rows={2}
            aria-invalid={Boolean(err('query'))}
          />
        </Field>

        <Field label="Notes (optional)" htmlFor="description" hint={err('description')}>
          <Textarea
            id="description"
            name="description"
            rows={2}
            maxLength={INVESTIGATION_LIMITS.descriptionMax}
          />
        </Field>

        <Field
          label="Related URL (optional)"
          htmlFor="subjectUrl"
          hint={
            err('subjectUrl') ??
            'A public web page about the subject, e.g. an advert or listing. It is checked before use.'
          }
        >
          <Input
            id="subjectUrl"
            name="subjectUrl"
            type="url"
            inputMode="url"
            maxLength={INVESTIGATION_LIMITS.urlMax}
            placeholder="https://"
            aria-invalid={Boolean(err('subjectUrl'))}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Country focus"
            htmlFor="region"
            hint={
              err('region') ??
              (definition?.regionSensitive
                ? 'Recommended for this category.'
                : 'Leave global unless location matters.')
            }
          >
            <Select id="region" name="region" defaultValue={preferences.defaultRegion ?? ''}>
              <option value="">Global</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Language (optional)"
            htmlFor="language"
            hint={err('language') ?? 'BCP 47 tag, e.g. en or fr.'}
          >
            <Input
              id="language"
              name="language"
              maxLength={20}
              defaultValue={preferences.defaultLanguage ?? ''}
            />
          </Field>
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">Research</h2>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="runNow" defaultChecked className="mt-0.5" />
            <span>Start research immediately</span>
          </label>
          <Field label="Data source" htmlFor="providerMode">
            <Select
              id="providerMode"
              name="providerMode"
              defaultValue={preferences.defaultProviderMode}
            >
              <option value="AUTO">Automatic (live if available, else demo)</option>
              <option value="LIVE" disabled={!liveAvailable}>
                Live web research{liveAvailable ? '' : ' (unavailable)'}
              </option>
              <option value="DEMO">Demo data only (no credits)</option>
            </Select>
          </Field>
          {!liveAvailable && (
            <p className="text-xs text-muted">
              {liveReason ?? 'Live research is not enabled.'} Demo data covers the sample subjects
              only.
            </p>
          )}
          {state.error && <Alert>{state.error}</Alert>}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? 'Creating…' : 'Create investigation'}
          </Button>
        </Card>
        <p className="px-1 text-xs text-muted">
          Duewise reports what public sources say and how well they agree. It does not give legal,
          financial or employment advice.
        </p>
      </div>
    </form>
  );
}
