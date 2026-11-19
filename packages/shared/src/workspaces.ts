import { z } from 'zod';

export const WORKSPACE_TYPES = ['PERSONAL', 'TEAM'] as const;
export type WorkspaceType = (typeof WORKSPACE_TYPES)[number];

/** Ordered from most to least privileged. */
export const WORKSPACE_ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

const ROLE_RANK: Record<WorkspaceRole, number> = { OWNER: 4, ADMIN: 3, MEMBER: 2, VIEWER: 1 };

/** True when `role` grants at least the privileges of `required`. */
export function hasRoleAtLeast(role: WorkspaceRole, required: WorkspaceRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[required];
}

export const WORKSPACE_NAME_MIN = 2;
export const WORKSPACE_NAME_MAX = 80;

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(WORKSPACE_NAME_MIN, `Name must be at least ${WORKSPACE_NAME_MIN} characters`)
  .max(WORKSPACE_NAME_MAX, `Name must be at most ${WORKSPACE_NAME_MAX} characters`);

export const createWorkspaceSchema = z.object({ name: workspaceNameSchema });
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const updateWorkspaceSchema = z.object({ name: workspaceNameSchema });
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  type: WorkspaceType;
  ownerId: string;
  createdAt: string;
  /** The requesting user's role in this workspace. */
  role: WorkspaceRole;
}

export interface WorkspaceMemberView {
  id: string;
  userId: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: WorkspaceRole;
  joinedAt: string;
}

/**
 * Converts a workspace name into a URL-safe slug base (without uniqueness suffix).
 * Falls back to "workspace" when the name has no usable characters.
 */
export function slugifyWorkspaceName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return slug || 'workspace';
}

/** Roles an admin can grant. OWNER is never assignable through the API. */
export const ASSIGNABLE_ROLES = ['ADMIN', 'MEMBER', 'VIEWER'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export interface AddMemberInput {
  email: string;
  role: AssignableRole;
}
