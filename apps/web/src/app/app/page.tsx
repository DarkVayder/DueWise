import type { Metadata } from 'next';
import Link from 'next/link';
import {
  INVESTIGATION_CATEGORIES,
  type InvestigationView,
  type Paginated,
  type ProvidersHealth,
  type UsageSummary,
  type UserProfile,
} from '@duewise/shared';
import { InvestigationStatusBadge, ProviderBadge } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardHeader, EmptyState, Stat } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { categoryLabel, relativeTime } from '@/lib/format';
import { getActiveWorkspace } from '@/lib/workspace';
import { startSample } from './actions';
import { QuickStart } from './quick-start';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const { active } = await getActiveWorkspace();
  const [me, recent, usage, providers] = await Promise.all([
    apiFetch<UserProfile>('/users/me'),
    apiFetch<Paginated<InvestigationView>>(`/investigations?workspaceId=${active.id}&pageSize=8`),
    apiFetch<UsageSummary>(`/usage?workspaceId=${active.id}`),
    apiFetch<ProvidersHealth>('/health/providers'),
  ]);
  const activeRuns = recent.items.filter((i) => i.status === 'QUEUED' || i.status === 'RUNNING');
  const canWrite = active.role !== 'VIEWER';
  const firstName = (me.displayName ?? '').split(' ')[0];

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm text-muted">{active.name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {firstName ? `Welcome back, ${firstName}.` : 'Welcome to Duewise.'} What do you need to
          know?
        </h1>
        {canWrite ? (
          <Card className="mt-4 p-4">
            <QuickStart
              workspaceId={active.id}
              defaultRegion={me.preferences.defaultRegion}
              defaultProviderMode={me.preferences.defaultProviderMode}
            />
          </Card>
        ) : (
          <p className="mt-2 text-sm text-muted">You have view-only access to this workspace.</p>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Investigations" value={recent.total} hint="In this workspace" />
        <Stat label="In progress" value={activeRuns.length} hint="Queued or researching" />
        <Stat
          label="Live searches this month"
          value={usage.live.searchesThisMonth}
          hint={`${usage.live.scrapesThisMonth} pages retrieved`}
        />
        <Stat
          label="Research mode"
          value={providers.live.available ? 'Live' : 'Demo'}
          hint={
            providers.live.available
              ? `${usage.global.requestsToday}/${usage.global.limitPerDay} live requests used today`
              : (providers.live.disabledReason ?? 'Live research is not enabled on this server')
          }
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card>
          <CardHeader
            title="Recent investigations"
            action={
              <Button asChild variant="ghost" size="sm">
                <Link href="/app/investigations">View all</Link>
              </Button>
            }
          />
          {recent.items.length === 0 ? (
            <EmptyState
              title="No investigations yet"
              description="Ask a question above, start from a template, or run one of the sample investigations."
            />
          ) : (
            <ul className="divide-y divide-border">
              {recent.items.map((i) => (
                <li key={i.id}>
                  <Link
                    href={`/app/investigations/${i.id}`}
                    className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-surface-muted"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{i.title}</p>
                      <p className="truncate text-xs text-muted">
                        {categoryLabel(i.category)} · {relativeTime(i.updatedAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <ProviderBadge mode={i.providerMode} />
                      <InvestigationStatusBadge status={i.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          {canWrite && (
            <Card>
              <CardHeader
                title="Sample investigations"
                description="Fictional demo data. No credits used."
              />
              <ul className="divide-y divide-border">
                {providers.demo.datasets.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {d.title.replace(/ \(fictional.*\)$/, '')}
                      </p>
                      <p className="truncate text-xs text-muted">{categoryLabel(d.category)}</p>
                    </div>
                    <form action={startSample}>
                      <input type="hidden" name="workspaceId" value={active.id} />
                      <input
                        type="hidden"
                        name="title"
                        value={`Sample: ${d.title.replace(/ \(fictional.*\)$/, '')}`}
                      />
                      <input type="hidden" name="category" value={d.category} />
                      <input type="hidden" name="query" value={d.sampleQuery} />
                      <Button type="submit" size="sm" variant="outline">
                        Run
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Start from a template" />
            <ul className="grid grid-cols-2 gap-2 p-3">
              {INVESTIGATION_CATEGORIES.map((c) => (
                <li key={c.key}>
                  <Link
                    href={`/app/investigations/new?category=${c.key}`}
                    className="block rounded-md border border-border px-3 py-2 text-sm hover:border-accent hover:bg-accent-soft"
                  >
                    {c.label}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          {activeRuns.length > 0 && (
            <Card>
              <CardHeader title="Research activity" />
              <ul className="divide-y divide-border">
                {activeRuns.map((i) => (
                  <li
                    key={i.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <Link href={`/app/investigations/${i.id}`} className="truncate hover:underline">
                      {i.title}
                    </Link>
                    <Badge tone="info">{i.status === 'RUNNING' ? 'Researching' : 'Queued'}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
