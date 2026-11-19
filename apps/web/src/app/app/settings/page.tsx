import type { Metadata } from 'next';
import Link from 'next/link';
import type {
  Paginated,
  ProvidersHealth,
  UsageRecordView,
  UsageSummary,
  UserProfile,
} from '@duewise/shared';
import { Badge, Card, CardHeader, PageHeader, ProgressBar, Stat } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { countryOptions, formatDateTime } from '@/lib/format';
import { getActiveWorkspace } from '@/lib/workspace';
import { PreferencesForm, ProfileForm } from './settings-forms';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const { active } = await getActiveWorkspace();
  const [me, usage, history, providers] = await Promise.all([
    apiFetch<UserProfile>('/users/me'),
    apiFetch<UsageSummary>(`/usage?workspaceId=${active.id}`),
    apiFetch<Paginated<UsageRecordView>>(`/usage/history?workspaceId=${active.id}&pageSize=15`),
    apiFetch<ProvidersHealth>('/health/providers'),
  ]);
  const live = providers.live;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your profile, research defaults, usage and research provider status."
      />
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Profile" />
            <div className="p-4">
              <ProfileForm me={me} />
            </div>
          </Card>
          <Card>
            <CardHeader
              title="Research preferences"
              description="Defaults for new investigations."
            />
            <div className="p-4">
              <PreferencesForm
                me={me}
                countries={countryOptions()}
                liveAvailable={live.available}
              />
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Workspace"
            description={`${active.name} · your role: ${active.role.toLowerCase()}`}
            action={
              <Link
                href={`/app/workspaces/${active.id}`}
                className="text-sm text-accent hover:underline"
              >
                Manage workspace
              </Link>
            }
          />
        </Card>

        <Card>
          <CardHeader
            title="Research provider"
            description="Live research uses the Oxylabs Web API through the Duewise server."
          />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Current mode" value={live.available ? 'Live' : 'Demo'} />
            <Stat
              label="Configured"
              value={live.configured ? 'Yes' : 'No'}
              hint="API key present on the server"
            />
            <Stat
              label="Kill switch"
              value={live.enabled ? 'On' : 'Off'}
              hint="Server-wide live research switch"
            />
            <Stat
              label="Last live success"
              value={live.lastSuccessAt ? formatDateTime(live.lastSuccessAt) : '—'}
              hint={
                live.lastFailureAt
                  ? `Last failure ${formatDateTime(live.lastFailureAt)}`
                  : undefined
              }
            />
          </div>
          {live.autoDisabled && (
            <p className="px-4 pb-4 text-sm text-danger">
              Disabled automatically: {live.disabledReason}
            </p>
          )}
          <div className="space-y-2 px-4 pb-4 text-sm">
            <div className="flex justify-between text-xs text-muted">
              <span>Live requests today (all users)</span>
              <span className="tabular-nums">
                {live.usage.requestsToday} / {live.usage.limitPerDay}
              </span>
            </div>
            <ProgressBar
              value={(live.usage.requestsToday / Math.max(1, live.usage.limitPerDay)) * 100}
              label="Daily live usage"
            />
            <div className="flex justify-between text-xs text-muted">
              <span>Live requests in total</span>
              <span className="tabular-nums">
                {live.usage.requestsTotal} / {live.usage.limitTotal}
              </span>
            </div>
            <ProgressBar
              value={(live.usage.requestsTotal / Math.max(1, live.usage.limitTotal)) * 100}
              label="Total live usage"
            />
            <p className="text-xs text-muted">
              Demo datasets: {providers.demo.datasets.map((d) => d.title).join(', ')}.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Usage in this workspace" description="This month (UTC)." />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Live searches" value={usage.live.searchesThisMonth} />
            <Stat label="Pages retrieved" value={usage.live.scrapesThisMonth} />
            <Stat label="Blocked by limits" value={usage.live.blockedThisMonth} />
            <Stat
              label="Your live runs today"
              value={`${usage.live.runsToday} / ${usage.live.runsPerUserPerDay}`}
            />
          </div>
          <div className="overflow-x-auto border-t border-border">
            {history.items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">
                No live provider requests yet. Demo research does not use credits. (
                {usage.demo.runsThisMonth} demo runs this month.)
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">When</th>
                    <th className="px-4 py-2 font-medium">Operation</th>
                    <th className="px-4 py-2 font-medium">Result</th>
                    <th className="px-4 py-2 font-medium">Investigation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.items.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap px-4 py-2 text-muted">
                        {formatDateTime(r.createdAt)}
                      </td>
                      <td className="px-4 py-2">
                        {r.operation === 'SEARCH' ? 'Search' : 'Page retrieval'}
                      </td>
                      <td className="px-4 py-2">
                        <Badge
                          tone={
                            r.status === 'SUCCEEDED'
                              ? 'success'
                              : r.status === 'BLOCKED'
                                ? 'warning'
                                : r.status === 'FAILED'
                                  ? 'danger'
                                  : 'neutral'
                          }
                        >
                          {r.status.toLowerCase()}
                          {r.httpStatus ? ` · ${r.httpStatus}` : ''}
                        </Badge>
                      </td>
                      <td className="px-4 py-2">
                        {r.investigationId ? (
                          <Link
                            href={`/app/investigations/${r.investigationId}`}
                            className="text-accent hover:underline"
                          >
                            Open
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
