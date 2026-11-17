import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hasRoleAtLeast, type WorkspaceMemberView, type WorkspaceSummary } from '@duewise/shared';
import { Badge, Card } from '@/components/ui/primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { RenameWorkspaceForm } from '../workspace-forms';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  let workspace: WorkspaceSummary;
  let members: WorkspaceMemberView[];
  try {
    [workspace, members] = await Promise.all([
      apiFetch<WorkspaceSummary>(`/workspaces/${id}`),
      apiFetch<WorkspaceMemberView[]>(`/workspaces/${id}/members`),
    ]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  const canManage = hasRoleAtLeast(workspace.role, 'ADMIN');

  return (
    <div className="space-y-6">
      <div>
        <Link href="/app/workspaces" className="text-sm text-muted hover:text-foreground">
          ← All workspaces
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{workspace.name}</h1>
          {workspace.type === 'PERSONAL' && <Badge tone="accent">Personal</Badge>}
          <Badge>Your role: {workspace.role.toLowerCase()}</Badge>
        </div>
        <p className="mt-1 text-xs text-muted">
          {workspace.slug} · created {new Date(workspace.createdAt).toLocaleDateString()}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <div className="border-b border-border px-4 py-3">
            <h2 className="font-semibold">Members</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Member</th>
                  <th className="px-4 py-2 font-medium">Role</th>
                  <th className="px-4 py-2 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2">
                      <p className="font-medium">{m.displayName ?? m.email}</p>
                      {m.displayName && <p className="text-xs text-muted">{m.email}</p>}
                    </td>
                    <td className="px-4 py-2">
                      <Badge>{m.role.toLowerCase()}</Badge>
                    </td>
                    <td className="px-4 py-2 text-muted">
                      {new Date(m.joinedAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {canManage && (
          <Card className="h-fit p-4">
            <h2 className="mb-3 font-semibold">Settings</h2>
            <RenameWorkspaceForm id={workspace.id} name={workspace.name} />
          </Card>
        )}
      </div>
    </div>
  );
}
