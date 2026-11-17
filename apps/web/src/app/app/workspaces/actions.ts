'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  type WorkspaceSummary,
} from '@duewise/shared';
import { ApiError, apiFetch } from '@/lib/api';

export interface FormState {
  error?: string;
  ok?: boolean;
}

export async function createWorkspace(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = createWorkspaceSchema.safeParse({ name: form.get('name') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  let created: WorkspaceSummary;
  try {
    created = await apiFetch<WorkspaceSummary>('/workspaces', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  revalidatePath('/app/workspaces');
  redirect(`/app/workspaces/${created.id}`);
}

export async function renameWorkspace(_prev: FormState, form: FormData): Promise<FormState> {
  const id = z.string().uuid().safeParse(form.get('id'));
  const parsed = updateWorkspaceSchema.safeParse({ name: form.get('name') });
  if (!id.success) return { error: 'Unknown workspace' };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  try {
    await apiFetch<WorkspaceSummary>(`/workspaces/${id.data}`, {
      method: 'PATCH',
      body: JSON.stringify(parsed.data),
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/app/workspaces/${id.data}`);
  revalidatePath('/app/workspaces');
  return { ok: true };
}
