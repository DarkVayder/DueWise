'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  createInvestigationSchema,
  INVESTIGATION_CATEGORY_KEYS,
  type InvestigationView,
  REQUESTED_PROVIDER_MODES,
} from '@duewise/shared';
import { ApiError, apiFetch } from '@/lib/api';

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

const emptyToUndefined = (v: FormDataEntryValue | null) =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;

async function run(id: string, providerMode: string): Promise<string | null> {
  try {
    await apiFetch(`/investigations/${id}/run`, {
      method: 'POST',
      body: JSON.stringify({ providerMode }),
    });
    return null;
  } catch (err) {
    if (err instanceof ApiError) return err.message;
    throw err;
  }
}

/** Full creation form. Optionally starts research straight away. */
export async function createInvestigation(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = createInvestigationSchema.safeParse({
    workspaceId: form.get('workspaceId'),
    title: form.get('title'),
    description: emptyToUndefined(form.get('description')),
    category: form.get('category'),
    mode: form.get('mode') ?? 'INVESTIGATE',
    query: form.get('query'),
    subjectUrl: emptyToUndefined(form.get('subjectUrl')),
    region: emptyToUndefined(form.get('region')),
    language: emptyToUndefined(form.get('language')),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      fieldErrors[key] ??= issue.message;
    }
    return { error: 'Please correct the highlighted fields.', fieldErrors };
  }
  const providerMode = z
    .enum(REQUESTED_PROVIDER_MODES)
    .catch('AUTO')
    .parse(form.get('providerMode'));

  let investigation: InvestigationView;
  try {
    investigation = await apiFetch<InvestigationView>('/investigations', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }

  let runError: string | null = null;
  if (form.get('runNow') === 'on') runError = await run(investigation.id, providerMode);
  revalidatePath('/app');
  redirect(
    `/app/investigations/${investigation.id}${runError ? `?notice=${encodeURIComponent(runError.slice(0, 300))}` : ''}`,
  );
}

/** Dashboard "universal research input": one question, one category, go. */
export async function quickStart(_prev: FormState, form: FormData): Promise<FormState> {
  const question = String(form.get('query') ?? '').trim();
  const category = z.enum(INVESTIGATION_CATEGORY_KEYS).safeParse(form.get('category'));
  const workspaceId = z.string().uuid().safeParse(form.get('workspaceId'));
  if (question.length < 3)
    return { error: 'Describe what you want to research (at least 3 characters).' };
  if (!category.success || !workspaceId.success) return { error: 'Choose a category.' };

  const title = question.length > 80 ? `${question.slice(0, 77).trimEnd()}…` : question;
  let investigation: InvestigationView;
  try {
    investigation = await apiFetch<InvestigationView>('/investigations', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: workspaceId.data,
        title: title.length >= 3 ? title : `Research: ${title}`,
        category: category.data,
        query: question.slice(0, 500),
        ...(emptyToUndefined(form.get('region'))
          ? { region: emptyToUndefined(form.get('region')) }
          : {}),
      }),
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  const providerMode = z
    .enum(REQUESTED_PROVIDER_MODES)
    .catch('AUTO')
    .parse(form.get('providerMode'));
  const runError = await run(investigation.id, providerMode);
  redirect(
    `/app/investigations/${investigation.id}${runError ? `?notice=${encodeURIComponent(runError.slice(0, 300))}` : ''}`,
  );
}

export async function runInvestigation(_prev: FormState, form: FormData): Promise<FormState> {
  const id = z.string().uuid().safeParse(form.get('id'));
  if (!id.success) return { error: 'Unknown investigation' };
  const providerMode = z
    .enum(REQUESTED_PROVIDER_MODES)
    .catch('AUTO')
    .parse(form.get('providerMode'));
  const error = await run(id.data, providerMode);
  if (error) return { error };
  revalidatePath(`/app/investigations/${id.data}`);
  return {};
}

export async function deleteInvestigation(_prev: FormState, form: FormData): Promise<FormState> {
  const id = z.string().uuid().safeParse(form.get('id'));
  if (!id.success) return { error: 'Unknown investigation' };
  try {
    await apiFetch(`/investigations/${id.data}`, { method: 'DELETE' });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  revalidatePath('/app/investigations');
  redirect('/app/investigations');
}
