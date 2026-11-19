'use server';

import { revalidatePath } from 'next/cache';
import { REQUESTED_PROVIDER_MODES } from '@duewise/shared';
import { z } from 'zod';
import { ApiError, apiFetch } from '@/lib/api';

export interface SettingsState {
  error?: string;
  ok?: string;
}

async function patchMe(body: unknown, ok: string): Promise<SettingsState> {
  try {
    await apiFetch('/users/me', { method: 'PATCH', body: JSON.stringify(body) });
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    throw err;
  }
  revalidatePath('/app', 'layout');
  return { ok };
}

export async function updateProfile(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const displayName = String(form.get('displayName') ?? '').trim();
  if (displayName.length > 120) return { error: 'Name must be at most 120 characters.' };
  return patchMe({ displayName: displayName || null }, 'Profile saved.');
}

export async function updatePreferences(
  _prev: SettingsState,
  form: FormData,
): Promise<SettingsState> {
  const mode = z.enum(REQUESTED_PROVIDER_MODES).safeParse(form.get('defaultProviderMode'));
  if (!mode.success) return { error: 'Choose a data source.' };
  return patchMe(
    {
      preferences: {
        defaultRegion: String(form.get('defaultRegion') ?? '') || null,
        defaultLanguage: String(form.get('defaultLanguage') ?? '').trim() || null,
        defaultProviderMode: mode.data,
      },
    },
    'Research preferences saved.',
  );
}
