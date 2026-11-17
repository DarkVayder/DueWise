import type { Metadata } from 'next';
import Link from 'next/link';
import type { WorkspaceSummary } from '@duewise/shared';
import { Badge, Card } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { CreateWorkspaceForm } from './workspace-forms';

export const metadata: Metadata = { title: 'Workspaces' };

export default async function WorkspacesPage() {
  const workspaces = await apiFetch<WorkspaceSummary[]>('/workspaces');

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">Workspaces</h1>
        <p className="mt-1 text-sm text-muted">
          Investigations, sources and reports belong to a workspace. Only its members can see them.
        </p>
        <Card className="mt-6 divide-y divide-border">
          {workspaces.map((w) => (
            <Link
              key={w.id}
              href={`/app/workspaces/${w.id}`}
              className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-background"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{w.name}</p>
                <p className="truncate text-xs text-muted">{w.slug}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                {w.type === 'PERSONAL' && <Badge tone="accent">Personal</Badge>}
                <Badge>{w.role.toLowerCase()}</Badge>
              </div>
            </Link>
          ))}
          {workspaces.length === 0 && (
            <p className="px-4 py-6 text-sm text-muted">You are not a member of any workspace.</p>
          )}
        </Card>
      </section>
      <aside>
        <Card className="p-4">
          <h2 className="font-semibold">New team workspace</h2>
          <p className="mb-4 mt-1 text-sm text-muted">Group related investigations together.</p>
          <CreateWorkspaceForm />
        </Card>
      </aside>
    </div>
  );
}
