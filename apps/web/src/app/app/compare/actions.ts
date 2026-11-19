'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ComparisonView } from '@duewise/shared';
import { ApiError, apiFetch } from '@/lib/api';

export interface CompareState {
  error?: string;
}

export async function createComparison(_prev: CompareState, form: FormData): Promise<CompareState> {
  const ids = z.array(z.string().uuid()).min(2).max(5).safeParse(form.getAll('ids'));
  if (!ids.success) return { error: 'Choose between two and five completed investigations.' };
  const title =
    String(form.get('title') ?? '')
      .trim()
      .slice(0, 200) || undefined;
  const [host, ...others] = ids.data;

  let comparison: ComparisonView;
  try {
    comparison = await apiFetch<ComparisonView>(`/investigations/${host}/compare`, {
      method: 'POST',
      body: JSON.stringify({ optionIds: others, ...(title ? { title } : {}) }),
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  redirect(`/app/comparisons/${comparison.id}`);
}
