'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { InvestigationView, WorkspaceSummary } from '@duewise/shared';
import { apiFetch } from '@/lib/api';
import { WORKSPACE_COOKIE } from '@/lib/workspace';

/** Switches the active workspace after confirming the user is a member. */
export async function switchWorkspace(form: FormData): Promise<void> {
  const id = z.string().uuid().safeParse(form.get('workspaceId'));
  if (!id.success) return;
  const workspaces = await apiFetch<WorkspaceSummary[]>('/workspaces');
  if (!workspaces.some((w) => w.id === id.data)) return;
  const store = await cookies();
  store.set(WORKSPACE_COOKIE, id.data, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath('/app', 'layout');
  redirect('/app');
}

/** Creates a demo investigation from a bundled sample and starts research immediately. */
export async function startSample(form: FormData): Promise<void> {
  const parsed = z
    .object({
      workspaceId: z.string().uuid(),
      title: z.string().min(3).max(140),
      category: z.string().min(2).max(40),
      query: z.string().min(3).max(500),
      mode: z.enum(['INVESTIGATE', 'VERIFY']).default('INVESTIGATE'),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const investigation = await apiFetch<InvestigationView>('/investigations', {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });
  await apiFetch(`/investigations/${investigation.id}/run`, {
    method: 'POST',
    body: JSON.stringify({ providerMode: 'DEMO' }),
  });
  redirect(`/app/investigations/${investigation.id}`);
}
