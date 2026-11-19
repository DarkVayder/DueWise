import Link from 'next/link';
import type { EvidenceRelationship, FindingView } from '@duewise/shared';
import { ConfidenceMeter, FindingStatusBadge, SourceTypeBadge } from '@/components/status';
import { Badge, Card } from '@/components/ui/primitives';

/** Link to a third-party page. Only http(s) URLs are rendered as links. */
export function ExternalLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  if (!/^https?:\/\//i.test(href)) return <span className={className}>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className={className}>
      {children}
    </a>
  );
}

const RELATIONSHIP: Record<
  EvidenceRelationship,
  { label: string; tone: 'success' | 'danger' | 'neutral' }
> = {
  SUPPORTS: { label: 'Supports', tone: 'success' },
  CONTRADICTS: { label: 'Contradicts', tone: 'danger' },
  MENTIONS: { label: 'States', tone: 'neutral' },
};

const KIND_LABEL: Record<string, string> = {
  claim: 'Claim checked',
  fact: 'Finding',
  warning: 'Warning sign',
  gap: 'Not found',
};

export function FindingCard({
  finding,
  investigationId,
}: {
  finding: FindingView;
  investigationId: string;
}) {
  return (
    <Card className="p-4" id={`finding-${finding.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            {KIND_LABEL[finding.kind] ?? 'Finding'}
          </p>
          <h3 className="mt-0.5 font-semibold">{finding.claim}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FindingStatusBadge status={finding.status} />
          <ConfidenceMeter value={finding.confidence} />
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">{finding.explanation}</p>

      {finding.sources.length > 0 && (
        <details
          className="group mt-3"
          open={finding.kind === 'claim' || finding.status === 'CONFLICTING_EVIDENCE'}
        >
          <summary className="cursor-pointer select-none text-sm font-medium text-accent">
            Evidence ({finding.sources.length}{' '}
            {finding.sources.length === 1 ? 'excerpt' : 'excerpts'})
          </summary>
          <ul className="mt-2 space-y-2">
            {finding.sources.map((s, i) => (
              <li
                key={`${s.sourceId}-${i}`}
                className="rounded-md border border-border bg-surface-muted p-3"
              >
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <Badge tone={RELATIONSHIP[s.relationship].tone}>
                    {RELATIONSHIP[s.relationship].label}
                  </Badge>
                  <SourceTypeBadge type={s.sourceType} />
                  <Link
                    href={`/app/investigations/${investigationId}?tab=sources&source=${s.sourceId}`}
                    className="font-medium text-foreground hover:underline"
                  >
                    {s.domain}
                  </Link>
                  <ExternalLink href={s.url} className="text-muted hover:underline">
                    Open page ↗
                  </ExternalLink>
                </div>
                <blockquote className="untrusted-text border-l-2 border-accent pl-3 text-sm">
                  {s.excerpt}
                </blockquote>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
