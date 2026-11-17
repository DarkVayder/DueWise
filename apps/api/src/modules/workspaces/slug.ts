import { randomBytes } from 'node:crypto';
import { slugifyWorkspaceName } from '@duewise/shared';

/** Slug with a short random suffix so names never need to be globally unique. */
export function generateWorkspaceSlug(name: string): string {
  return `${slugifyWorkspaceName(name)}-${randomBytes(3).toString('hex')}`;
}
