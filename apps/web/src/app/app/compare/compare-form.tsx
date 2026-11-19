'use client';

import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, Field, Input } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import { createComparison, type CompareState } from './actions';

interface Option {
  id: string;
  title: string;
  category: string;
  categoryLabel: string;
  providerMode: string | null;
}

export function CompareForm({ options, initial }: { options: Option[]; initial: string[] }) {
  const [state, action, pending] = useActionState<CompareState, FormData>(createComparison, {});
  const [selected, setSelected] = useState<string[]>(
    initial.filter((id) => options.some((o) => o.id === id)),
  );
  const category = options.find((o) => o.id === selected[0])?.category ?? null;

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 5 ? prev : [...prev, id],
    );

  return (
    <form action={action} className="space-y-4">
      {selected.map((id) => (
        <input key={id} type="hidden" name="ids" value={id} />
      ))}
      <fieldset>
        <legend className="text-sm font-medium">
          Options (2–5 completed investigations of the same category)
        </legend>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {options.map((o) => {
            const checked = selected.includes(o.id);
            const disabled =
              !checked && ((category !== null && o.category !== category) || selected.length >= 5);
            return (
              <li key={o.id}>
                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm',
                    checked ? 'border-accent bg-accent-soft' : 'border-border',
                    disabled && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggle(o.id)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{o.title}</span>
                    <span className="text-xs text-muted">
                      {o.categoryLabel}
                      {o.providerMode === 'DEMO' ? ' · demo data' : ''}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <Field label="Title (optional)" htmlFor="comparison-title">
        <Input
          id="comparison-title"
          name="title"
          maxLength={200}
          placeholder="e.g. Laptops for the design team"
        />
      </Field>
      {state.error && <Alert>{state.error}</Alert>}
      <Button type="submit" disabled={pending || selected.length < 2}>
        {pending ? 'Comparing…' : `Compare ${selected.length || ''} options`.replace('  ', ' ')}
      </Button>
    </form>
  );
}
