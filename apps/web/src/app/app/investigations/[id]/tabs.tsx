import Link from 'next/link';
import {
  type AnalysisView,
  FINDING_KINDS,
  FINDING_STATUSES,
  type FindingView,
  getField,
  type InvestigationView,
  type Paginated,
  type ReportView,
  SOURCE_TYPE_LABELS,
  type SourceDetailView,
  type SourceType,
  type SourceView,
} from '@duewise/shared';
import { ExternalLink, FindingCard } from '@/components/evidence';
import { ReportView as ReportArticle } from '@/components/report-view';
import { FindingStatusBadge, ProviderBadge, SourceTypeBadge } from '@/components/status';
import { Badge, Card, CardHeader, EmptyState } from '@/components/ui/primitives';
import { FINDING_STATUS_TONE, findingStatusLabel, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ExportButtons } from './controls';

const base = (id: string) => `/app/investigations/${id}`;
const MAX_PREVIEW = 20_000;

// --------------------------------------------------------------------------------------
// Overview
// --------------------------------------------------------------------------------------

export function OverviewTab({
  investigation,
  analysis,
  findings,
}: {
  investigation: InvestigationView;
  analysis: AnalysisView;
  findings: FindingView[];
}) {
  const claim = findings.find((f) => f.kind === 'claim');
  const attention = findings.filter(
    (f) => analysis.attention.some((a) => a.findingId === f.id) && f.kind !== 'claim',
  );
  const supported = findings.filter(
    (f) => f.kind === 'fact' && (f.status === 'SUPPORTED' || f.status === 'PARTIALLY_SUPPORTED'),
  );
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        {claim && (
          <section>
            <h2 className="mb-2 font-semibold">Claim assessment</h2>
            <FindingCard finding={claim} investigationId={investigation.id} />
          </section>
        )}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Needs your attention</h2>
            <Link
              href={`${base(investigation.id)}?tab=findings`}
              className="text-sm text-accent hover:underline"
            >
              All findings
            </Link>
          </div>
          {attention.length === 0 ? (
            <Card>
              <EmptyState
                title="No conflicts or warning signs found"
                description="That only reflects the sources that were checked. Review the findings and limitations."
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {attention.map((f) => (
                <FindingCard key={f.id} finding={f} investigationId={investigation.id} />
              ))}
            </div>
          )}
        </section>
        {supported.length > 0 && (
          <section>
            <h2 className="mb-2 font-semibold">What the sources agree on</h2>
            <Card>
              <ul className="divide-y divide-border">
                {supported.map((f) => (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <Link
                      href={`${base(investigation.id)}?tab=findings#finding-${f.id}`}
                      className="font-medium hover:underline"
                    >
                      {f.claim}
                    </Link>
                    <FindingStatusBadge status={f.status} />
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        )}
      </div>
      <aside className="space-y-4">
        <Card className="p-4 text-sm">
          <h2 className="font-semibold">Evidence at a glance</h2>
          <StatusBars counts={analysis.findingsByStatus} />
          <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <dt className="text-muted">Sources read</dt>
            <dd className="text-right font-medium tabular-nums">{analysis.sources.retrieved}</dd>
            <dt className="text-muted">Independent domains</dt>
            <dd className="text-right font-medium tabular-nums">
              {analysis.sources.independentDomains}
            </dd>
            <dt className="text-muted">Unusable sources</dt>
            <dd className="text-right font-medium tabular-nums">{analysis.sources.failed}</dd>
          </dl>
        </Card>
        {analysis.coverage.expected.length > 0 && (
          <Card className="p-4 text-sm">
            <h2 className="font-semibold">Coverage</h2>
            <ul className="mt-2 space-y-1">
              {analysis.coverage.expected.map((k) => (
                <li key={k} className="flex items-center justify-between gap-2">
                  <span>{getField(k)?.label ?? k}</span>
                  {analysis.coverage.missing.includes(k) ? (
                    <Badge>Not found</Badge>
                  ) : (
                    <Badge tone="success">Found</Badge>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {analysis.limitations.length > 0 && (
          <Card className="p-4 text-sm">
            <h2 className="font-semibold">Limitations</h2>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted">
              {analysis.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </Card>
        )}
      </aside>
    </div>
  );
}

function StatusBars({ counts }: { counts: AnalysisView['findingsByStatus'] }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  const tone: Record<string, string> = {
    success: 'bg-success',
    info: 'bg-info',
    warning: 'bg-warning',
    danger: 'bg-danger',
    neutral: 'bg-muted',
  };
  return (
    <ul className="mt-3 space-y-2">
      {FINDING_STATUSES.map((s) => (
        <li key={s} className="text-xs">
          <div className="flex justify-between">
            <span>{findingStatusLabel(s)}</span>
            <span className="tabular-nums text-muted">{counts[s]}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-surface-muted">
            <div
              className={cn('h-full rounded-full', tone[FINDING_STATUS_TONE[s]])}
              style={{ width: `${(counts[s] / total) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

// --------------------------------------------------------------------------------------
// Sources
// --------------------------------------------------------------------------------------

export function SourcesTab({
  investigationId,
  sources,
  selected,
}: {
  investigationId: string;
  sources: Paginated<SourceView>;
  selected: SourceDetailView | null;
}) {
  if (sources.total === 0) {
    return (
      <Card>
        <EmptyState
          title="No sources yet"
          description="Sources appear here once research has run."
        />
      </Card>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <ul className="space-y-2" aria-label="Sources">
        {sources.items.map((s) => {
          const isSelected = selected?.id === s.id;
          return (
            <li key={s.id}>
              <Link
                href={`${base(investigationId)}?tab=sources&source=${s.id}`}
                aria-current={isSelected ? 'true' : undefined}
                className={cn(
                  'block rounded-lg border bg-surface p-3 hover:border-accent',
                  isSelected ? 'border-accent ring-1 ring-accent' : 'border-border',
                )}
              >
                <p className="line-clamp-2 text-sm font-medium">{s.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted">{s.domain}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  <SourceTypeBadge type={s.sourceType} />
                  {s.status === 'RETRIEVED' ? (
                    <Badge tone="success">Read</Badge>
                  ) : s.status === 'DISCOVERED' ? (
                    <Badge tone="info">Pending</Badge>
                  ) : (
                    <Badge tone="danger">{s.status === 'SKIPPED' ? 'Skipped' : 'Failed'}</Badge>
                  )}
                  {s.reused && <Badge title="Reused from a recent retrieval">Reused</Badge>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      <div>
        {selected ? (
          <Card>
            <CardHeader
              title={selected.title}
              description={
                <span className="flex flex-wrap items-center gap-2">
                  <ExternalLink
                    href={selected.url}
                    className="break-all text-accent hover:underline"
                  >
                    {selected.url}
                  </ExternalLink>
                </span>
              }
            />
            <div className="space-y-3 p-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <SourceTypeBadge type={selected.sourceType} />
                <ProviderBadge mode={selected.providerMode} />
                {selected.retrievedAt && (
                  <Badge>Retrieved {formatDateTime(selected.retrievedAt)}</Badge>
                )}
                {selected.contentTruncated && <Badge tone="warning">Truncated</Badge>}
              </div>
              {selected.finalUrl && selected.finalUrl !== selected.url && (
                <p className="text-xs text-muted">Redirected to {selected.finalUrl}</p>
              )}
              {selected.failureReason && <p className="text-danger">{selected.failureReason}</p>}
              {selected.snippet && (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">
                    Search snippet (not used as evidence)
                  </p>
                  <p className="untrusted-text mt-1 text-muted">{selected.snippet}</p>
                </div>
              )}
              {selected.contentMarkdown ? (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">
                    Retrieved text ({selected.contentLength.toLocaleString()} characters, shown as
                    plain text)
                  </p>
                  <div className="untrusted-text mt-1 max-h-[32rem] overflow-y-auto rounded-md border border-border bg-surface-muted p-3 font-mono text-xs">
                    {selected.contentMarkdown.slice(0, MAX_PREVIEW)}
                  </div>
                  {selected.contentMarkdown.length > MAX_PREVIEW && (
                    <p className="mt-1 text-xs text-muted">
                      Preview limited to the first 20,000 characters.
                    </p>
                  )}
                </div>
              ) : null}
              <p className="text-xs text-muted">
                Third-party content is shown as plain text and may be inaccurate, outdated or
                adversarial.
              </p>
            </div>
          </Card>
        ) : (
          <Card>
            <EmptyState
              title="Select a source"
              description="Choose a source to see its details and the text that was read."
            />
          </Card>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------------------
// Findings
// --------------------------------------------------------------------------------------

export function FindingsTab({
  investigationId,
  findings,
  kind,
  status,
}: {
  investigationId: string;
  findings: FindingView[];
  kind?: string;
  status?: string;
}) {
  const filterLink = (next: { kind?: string; status?: string }) => {
    const params = new URLSearchParams({ tab: 'findings' });
    if (next.kind) params.set('kind', next.kind);
    if (next.status) params.set('status', next.status);
    return `${base(investigationId)}?${params}`;
  };
  const chip = (active: boolean) =>
    cn(
      'rounded-full border px-3 py-1 text-xs',
      active
        ? 'border-accent bg-accent-soft text-accent'
        : 'border-border text-muted hover:text-foreground',
    );
  const kindLabels: Record<string, string> = {
    claim: 'Claims',
    fact: 'Facts',
    warning: 'Warnings',
    gap: 'Not found',
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" aria-label="Filter findings">
        <Link href={filterLink({ status })} className={chip(!kind)}>
          All types
        </Link>
        {FINDING_KINDS.map((k) => (
          <Link key={k} href={filterLink({ kind: k, status })} className={chip(kind === k)}>
            {kindLabels[k]}
          </Link>
        ))}
        <span className="mx-1 border-l border-border" />
        <Link href={filterLink({ kind })} className={chip(!status)}>
          Any status
        </Link>
        {FINDING_STATUSES.map((s) => (
          <Link key={s} href={filterLink({ kind, status: s })} className={chip(status === s)}>
            {findingStatusLabel(s)}
          </Link>
        ))}
      </div>
      {findings.length === 0 ? (
        <Card>
          <EmptyState
            title="No findings match"
            description="Change the filters, or run the research if it has not completed."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {findings.map((f) => (
            <FindingCard key={f.id} finding={f} investigationId={investigationId} />
          ))}
        </div>
      )}
      <p className="text-xs text-muted">
        Findings are extracted from page text with pattern rules and assessed by agreement between
        independent sources. Evidence strength is an internal quality score, not a probability.
      </p>
    </div>
  );
}

// --------------------------------------------------------------------------------------
// Analysis
// --------------------------------------------------------------------------------------

export function AnalysisTab({ analysis }: { analysis: AnalysisView }) {
  const typeEntries = Object.entries(analysis.sourcesByType) as Array<[SourceType, number]>;
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card className="p-4">
        <h2 className="font-semibold">Findings by status</h2>
        <StatusBars counts={analysis.findingsByStatus} />
      </Card>
      <Card className="p-4">
        <h2 className="font-semibold">Sources by type</h2>
        {typeEntries.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No sources were read.</p>
        ) : (
          <ul className="mt-3 space-y-1.5 text-sm">
            {typeEntries.map(([type, n]) => (
              <li key={type} className="flex justify-between">
                <span>{SOURCE_TYPE_LABELS[type]}</span>
                <span className="tabular-nums text-muted">{n}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">
          {analysis.sources.retrieved} read · {analysis.sources.failed} unusable ·{' '}
          {analysis.sources.independentDomains} independent domains. Types are inferred from domain
          names and can be wrong.
        </p>
      </Card>
      <Card className="p-4 md:col-span-2">
        <h2 className="font-semibold">Attention points</h2>
        {analysis.attention.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No conflicts, contradictions or warning signs were found in the sources checked.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {analysis.attention.map((a) => (
              <li
                key={a.findingId}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span>{a.claim}</span>
                <FindingStatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="p-4 md:col-span-2">
        <h2 className="font-semibold">Method and limitations</h2>
        <p className="mt-2 text-sm text-muted">{analysis.method}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          {analysis.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

// --------------------------------------------------------------------------------------
// Report
// --------------------------------------------------------------------------------------

export function ReportTab({
  investigationId,
  report,
  versions,
}: {
  investigationId: string;
  report: ReportView | null;
  versions: Array<{ id: string; version: number; createdAt: string }>;
}) {
  if (!report) {
    return (
      <Card>
        <EmptyState
          title="No report yet"
          description="A report is generated automatically when research completes."
        />
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Version</span>
          {versions.map((v) => (
            <Link
              key={v.id}
              href={`${base(investigationId)}?tab=report&report=${v.id}`}
              className={cn(
                'rounded-md border px-2 py-0.5 text-xs',
                v.id === report.id
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-muted hover:text-foreground',
              )}
              title={formatDateTime(v.createdAt)}
            >
              v{v.version}
            </Link>
          ))}
        </div>
        <ExportButtons id={investigationId} version={report.version} />
      </div>
      <ReportArticle
        report={report.content}
        version={report.version}
        createdAt={report.createdAt}
      />
    </div>
  );
}
