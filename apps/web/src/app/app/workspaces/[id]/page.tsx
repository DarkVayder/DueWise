import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  hasRoleAtLeast,
  type UserProfile,
  type WorkspaceMemberView,
  type WorkspaceSummary,
} from '@duewise/shared';
import { Badge, Card, CardHeader } from '@/components/ui/primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { AddMemberForm, MemberRoleSelect, RemoveMemberButton } from '../member-forms';
import { RenameWorkspaceForm } from '../workspace-forms';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  let workspace: WorkspaceSummary;
  let members: WorkspaceMemberView[];
  let me: UserProfile;
  try {
    [workspace, members, me] = await Promise.all([
      apiFetch<WorkspaceSummary>(`/workspaces/${id}`),
      apiFetch<WorkspaceMemberView[]>(`/workspaces/${id}/members`),
      apiFetch<UserProfile>('/users/me'),
    ]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  const canManage = hasRoleAtLeast(workspace.role, 'ADMIN');
  const isTeam = workspace.type === 'TEAM';

  return (
    <div className="space-y-6">
      <div>
        <Link href="/app/workspaces" className="text-sm text-muted hover:text-foreground">
          ← All workspaces
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{workspace.name}</h1>
          {!isTeam && <Badge tone="accent">Personal</Badge>}
          <Badge>Your role: {workspace.role.toLowerCase()}</Badge>
        </div>
        <p className="mt-1 text-xs text-muted">
          {workspace.slug} · created {formatDate(workspace.createdAt)}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader
            title="Members"
            description={
              isTeam
                ? 'Members see every investigation, source and report in this workspace.'
                : 'Personal workspaces are private to you.'
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Member</th>
                  <th className="px-4 py-2 font-medium">Role</th>
                  <th className="hidden px-4 py-2 font-medium sm:table-cell">Joined</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {members.map((m) => {
                  const self = m.userId === me.id;
                  const editable = canManage && m.role !== 'OWNER' && !self;
                  return (
                    <tr key={m.id}>
                      <td className="px-4 py-2">
                        <p className="font-medium">
                          {m.displayName ?? m.email}
                          {self && <span className="ml-1 text-xs text-muted">(you)</span>}
                        </p>
                        {m.displayName && <p className="text-xs text-muted">{m.email}</p>}
                      </td>
                      <td className="px-4 py-2">
                        {editable ? (
                          <MemberRoleSelect
                            workspaceId={workspace.id}
                            memberId={m.id}
                            role={m.role}
                          />
                        ) : (
                          <Badge>{m.role.toLowerCase()}</Badge>
                        )}
                      </td>
                      <td className="hidden px-4 py-2 text-muted sm:table-cell">
                        {formatDate(m.joinedAt)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {m.role !== 'OWNER' && (editable || self) && (
                          <RemoveMemberButton
                            workspaceId={workspace.id}
                            memberId={m.id}
                            leaving={self}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {canManage && (
          <div className="space-y-4">
            <Card className="p-4">
              <h2 className="mb-3 font-semibold">Settings</h2>
              <RenameWorkspaceForm id={workspace.id} name={workspace.name} />
            </Card>
            {isTeam && (
              <Card className="p-4">
                <h2 className="mb-3 font-semibold">Add a member</h2>
                <AddMemberForm workspaceId={workspace.id} />
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
