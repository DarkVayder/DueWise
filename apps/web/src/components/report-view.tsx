import type { ReportContent, ReportFindingEntry } from '@duewise/shared';
import { ExternalLink } from '@/components/evidence';
import { ConfidenceMeter, FindingStatusBadge, ProviderBadge } from '@/components/status';
import { Alert, Badge } from '@/components/ui/primitives';
import { countryName, formatDate, formatDateTime, sourceTypeLabel } from '@/lib/format';

function Refs({ entry }: { entry: ReportFindingEntry }) {
  const group = (label: string, list: number[]) =>
    list.length ? (
      <span>
        {label}{' '}
        {list.map((n) => (
          <a key={n} href={`#source-${n}`} className="font-medium text-accent hover:underline">
            [{n}]
          </a>
        ))}
      </span>
    ) : null;
  const parts = [
    group('Supported by', entry.supports),
    group('Contradicted by', entry.contradicts),
    group('Stated in', entry.mentions),
  ].filter(Boolean);
  if (!parts.length) return null;
  return <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-muted">{parts}</p>;
}

function Entry({ entry }: { entry: ReportFindingEntry }) {
  return (
    <li className="border-b border-border py-3 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-medium">{entry.claim}</p>
        <div className="flex items-center gap-2">
          <FindingStatusBadge status={entry.status} />
          <ConfidenceMeter value={entry.confidence} />
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">{entry.explanation}</p>
      <Refs entry={entry} />
    </li>
  );
}

function Section({
  title,
  entries,
  tone,
}: {
  title: string;
  entries: ReportFindingEntry[];
  tone?: string;
}) {
  if (!entries.length) return null;
  return (
    <section className="mt-8">
      <h2 className={`border-b border-border pb-2 text-lg font-semibold ${tone ?? ''}`}>{title}</h2>
      <ul>
        {entries.map((e) => (
          <Entry key={e.findingId} entry={e} />
        ))}
      </ul>
    </section>
  );
}

/** Renders a report from its structured content (never from Markdown or HTML). */
export function ReportView({
  report,
  version,
  createdAt,
}: {
  report: ReportContent;
  version: number;
  createdAt: string;
}) {
  return (
    <article className="rounded-lg border border-border bg-surface px-5 py-6 sm:px-8 sm:py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">
          Duewise evidence report
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{report.title}</h1>
        <p className="mt-2 text-sm text-muted">{report.question}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
          <Badge>{report.category}</Badge>
          <Badge>{report.mode.toLowerCase()}</Badge>
          <ProviderBadge mode={report.providerMode} />
          <span>{countryName(report.region)}</span>
          <span>·</span>
          <span>
            Version {version} · {formatDateTime(createdAt)}
          </span>
        </div>
      </header>

      {report.providerMode === 'DEMO' && (
        <Alert tone="warning" className="mt-5">
          This report is based on demo data about fictional subjects. It is not live web research.
        </Alert>
      )}

      <section className="mt-6 rounded-md bg-surface-muted p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Summary</h2>
        <p className="mt-1">{report.summary.headline}</p>
      </section>

      {report.claimAssessment && (
        <Section title="Claim assessment" entries={[report.claimAssessment]} />
      )}
      <Section title="Key findings" entries={report.keyFindings} />
      <Section title="Conflicting evidence" entries={report.conflicts} tone="text-warning" />
      <Section title="Warning signs" entries={report.warnings} tone="text-danger" />
      <Section title="Not found" entries={report.gaps} />

      <section className="mt-8">
        <h2 className="border-b border-border pb-2 text-lg font-semibold">Sources</h2>
        <ol className="mt-2 space-y-2">
          {report.sources.map((s) => (
            <li key={s.ref} id={`source-${s.ref}`} className="flex gap-3 text-sm">
              <span className="w-7 shrink-0 font-medium tabular-nums text-muted">[{s.ref}]</span>
              <div className="min-w-0">
                <ExternalLink href={s.url} className="font-medium hover:underline">
                  {s.title}
                </ExternalLink>
                <p className="text-xs text-muted">
                  {s.domain} · {sourceTypeLabel(s.sourceType)}
                  {s.status !== 'RETRIEVED' ? ` · ${s.status.toLowerCase()}` : ''}
                  {s.retrievedAt ? ` · retrieved ${formatDate(s.retrievedAt)}` : ''}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-8">
        <h2 className="border-b border-border pb-2 text-lg font-semibold">Limitations</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          {report.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="border-b border-border pb-2 text-lg font-semibold">Method</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          {report.methodology.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </section>

      <p className="mt-8 border-t border-border pt-4 text-xs italic text-muted">
        {report.disclaimer}
      </p>
    </article>
  );
}
