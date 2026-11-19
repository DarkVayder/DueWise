import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  type AnalysisView,
  FINDING_KINDS,
  FINDING_STATUSES,
  type FindingView,
  type InvestigationStatusView,
  type InvestigationView,
  type Paginated,
  type ProvidersHealth,
  type ReportView,
  type SourceDetailView,
  type SourceView,
  type UserProfile,
} from '@duewise/shared';
import { InvestigationStatusBadge, ProviderBadge } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Alert, Badge } from '@/components/ui/primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { categoryLabel, countryName, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { getActiveWorkspace } from '@/lib/workspace';
import { DeleteInvestigation, RunControls } from './controls';
import { ResearchProgress } from './research-progress';
import { AnalysisTab, FindingsTab, OverviewTab, ReportTab, SourcesTab } from './tabs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS = ['overview', 'sources', 'findings', 'analysis', 'report'] as const;
type Tab = (typeof TABS)[number];

export const metadata: Metadata = { title: 'Investigation' };

async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export default async function InvestigationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID_RE.test(id)) notFound();

  const investigation = await orNull(apiFetch<InvestigationView>(`/investigations/${id}`));
  if (!investigation) notFound();

  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? '')
    ? (sp.tab as Tab)
    : 'overview';
  const [status, me, providers, workspace] = await Promise.all([
    apiFetch<InvestigationStatusView>(`/investigations/${id}/status`),
    apiFetch<UserProfile>('/users/me'),
    apiFetch<ProvidersHealth>('/health/providers'),
    getActiveWorkspace(),
  ]);
  const membership = workspace.all.find((w) => w.id === investigation.workspaceId);
  const role = membership?.role ?? 'VIEWER';
  const canWrite = role !== 'VIEWER';
  const canDelete = role === 'OWNER' || role === 'ADMIN' || investigation.createdById === me.id;
  const active = status.status === 'QUEUED' || status.status === 'RUNNING';
  const hasResults = status.counts.sources > 0 && !active;

  let body: React.ReactNode = null;
  if (tab === 'overview' && hasResults) {
    const [analysis, findings] = await Promise.all([
      apiFetch<AnalysisView>(`/investigations/${id}/analysis`),
      apiFetch<FindingView[]>(`/investigations/${id}/findings`),
    ]);
    body = <OverviewTab investigation={investigation} analysis={analysis} findings={findings} />;
  } else if (tab === 'sources') {
    const sources = await apiFetch<Paginated<SourceView>>(
      `/investigations/${id}/sources?pageSize=100`,
    );
    const selectedId = sp.source && UUID_RE.test(sp.source) ? sp.source : sources.items[0]?.id;
    const selected = selectedId
      ? await orNull(apiFetch<SourceDetailView>(`/investigations/${id}/sources/${selectedId}`))
      : null;
    body = <SourcesTab investigationId={id} sources={sources} selected={selected} />;
  } else if (tab === 'findings') {
    const kind = (FINDING_KINDS as readonly string[]).includes(sp.kind ?? '') ? sp.kind : undefined;
    const fstatus = (FINDING_STATUSES as readonly string[]).includes(sp.status ?? '')
      ? sp.status
      : undefined;
    const q = new URLSearchParams();
    if (kind) q.set('kind', kind);
    if (fstatus) q.set('status', fstatus);
    const findings = await apiFetch<FindingView[]>(`/investigations/${id}/findings?${q}`);
    body = <FindingsTab investigationId={id} findings={findings} kind={kind} status={fstatus} />;
  } else if (tab === 'analysis' && hasResults) {
    body = (
      <AnalysisTab analysis={await apiFetch<AnalysisView>(`/investigations/${id}/analysis`)} />
    );
  } else if (tab === 'report') {
    const versions = await apiFetch<Array<{ id: string; version: number; createdAt: string }>>(
      `/investigations/${id}/reports`,
    );
    const wanted = sp.report && UUID_RE.test(sp.report) ? sp.report : null;
    const report = wanted
      ? await orNull(apiFetch<ReportView>(`/reports/${wanted}`))
      : await orNull(apiFetch<ReportView>(`/investigations/${id}/report`));
    body = (
      <ReportTab
        investigationId={id}
        report={report && report.investigationId === id ? report : null}
        versions={versions}
      />
    );
  }

  const runLabel = investigation.status === 'DRAFT' ? 'Start research' : 'Run again';

  return (
    <div className="space-y-6">
      <div>
        <Link href="/app/investigations" className="text-sm text-muted hover:text-foreground">
          ← Investigations
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{investigation.title}</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted">{investigation.query}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <InvestigationStatusBadge status={investigation.status} />
              <ProviderBadge mode={investigation.providerMode} />
              <Badge>{categoryLabel(investigation.category)}</Badge>
              <Badge>{investigation.mode.toLowerCase()}</Badge>
              <span>{countryName(investigation.region)}</span>
              <span>· Created {formatDate(investigation.createdAt)}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && !active && (
              <RunControls
                id={id}
                label={runLabel}
                defaultMode={me.preferences.defaultProviderMode}
                liveAvailable={providers.live.available}
              />
            )}
            {investigation.status === 'COMPLETED' && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/app/compare?with=${id}`}>Compare</Link>
              </Button>
            )}
            {canDelete && !active && <DeleteInvestigation id={id} />}
          </div>
        </div>
      </div>

      {sp.notice && <Alert tone="warning">{sp.notice}</Alert>}
      <ResearchProgress key={`${status.job?.id ?? 'none'}-${status.status}`} initial={status} />
      {investigation.status === 'FAILED' && status.job?.errorMessage && (
        <Alert>
          <strong>Research failed.</strong> {status.job.errorMessage}{' '}
          {canWrite && 'You can run it again, or switch to demo data if this is a sample subject.'}
        </Alert>
      )}

      <nav
        aria-label="Investigation sections"
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/app/investigations/${id}?tab=${t}`}
            aria-current={tab === t ? 'page' : undefined}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm capitalize',
              tab === t
                ? 'border-accent font-medium text-accent'
                : 'border-transparent text-muted hover:text-foreground',
            )}
          >
            {t}
          </Link>
        ))}
      </nav>

      {body ?? (
        <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center text-sm text-muted">
          {active
            ? 'Results will appear here when research completes.'
            : investigation.status === 'DRAFT'
              ? 'Start the research to collect sources and findings.'
              : 'No results to show yet.'}
        </div>
      )}
    </div>
  );
}
