import 'server-only';
import { cookies } from 'next/headers';
import type { WorkspaceSummary } from '@duewise/shared';
import { apiFetch } from './api';

export const WORKSPACE_COOKIE = 'dw_ws';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The workspace the user is working in. Stored in a cookie for convenience only: every API
 * call still checks membership, so a tampered cookie simply falls back to the first workspace.
 */
export async function getActiveWorkspace(): Promise<{
  active: WorkspaceSummary;
  all: WorkspaceSummary[];
}> {
  const all = await apiFetch<WorkspaceSummary[]>('/workspaces');
  const store = await cookies();
  const wanted = store.get(WORKSPACE_COOKIE)?.value;
  const active =
    (wanted && UUID_RE.test(wanted) ? all.find((w) => w.id === wanted) : undefined) ?? all[0];
  if (!active) throw new Error('No workspace available');
  return { active, all };
}
