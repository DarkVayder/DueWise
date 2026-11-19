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

const memberRole = z.enum(['ADMIN', 'MEMBER', 'VIEWER']);

export async function addMember(_prev: FormState, form: FormData): Promise<FormState> {
  const workspaceId = z.string().uuid().safeParse(form.get('workspaceId'));
  const email = z.string().trim().email().max(254).safeParse(form.get('email'));
  const role = memberRole.safeParse(form.get('role'));
  if (!workspaceId.success) return { error: 'Unknown workspace' };
  if (!email.success) return { error: 'Enter a valid email address.' };
  if (!role.success) return { error: 'Choose a role.' };
  try {
    await apiFetch(`/workspaces/${workspaceId.data}/members`, {
      method: 'POST',
      body: JSON.stringify({ email: email.data, role: role.data }),
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/app/workspaces/${workspaceId.data}`);
  return { ok: true };
}

export async function changeMemberRole(_prev: FormState, form: FormData): Promise<FormState> {
  const workspaceId = z.string().uuid().safeParse(form.get('workspaceId'));
  const memberId = z.string().uuid().safeParse(form.get('memberId'));
  const role = memberRole.safeParse(form.get('role'));
  if (!workspaceId.success || !memberId.success || !role.success)
    return { error: 'Invalid request' };
  try {
    await apiFetch(`/workspaces/${workspaceId.data}/members/${memberId.data}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: role.data }),
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/app/workspaces/${workspaceId.data}`);
  return { ok: true };
}

export async function removeMember(_prev: FormState, form: FormData): Promise<FormState> {
  const workspaceId = z.string().uuid().safeParse(form.get('workspaceId'));
  const memberId = z.string().uuid().safeParse(form.get('memberId'));
  if (!workspaceId.success || !memberId.success) return { error: 'Invalid request' };
  try {
    await apiFetch(`/workspaces/${workspaceId.data}/members/${memberId.data}`, {
      method: 'DELETE',
    });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  if (form.get('leaving') === 'true') {
    revalidatePath('/app', 'layout');
    redirect('/app/workspaces');
  }
  revalidatePath(`/app/workspaces/${workspaceId.data}`);
  return { ok: true };
}
