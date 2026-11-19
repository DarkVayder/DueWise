import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ComparisonView } from '@duewise/shared';
import { FindingStatusBadge } from '@/components/status';
import { Badge, Card, CardHeader, PageHeader } from '@/components/ui/primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Comparison' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ComparisonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  let comparison: ComparisonView;
  try {
    comparison = await apiFetch<ComparisonView>(`/comparisons/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const { result, options } = comparison;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/app/compare" className="hover:text-foreground">
            ← Compare
          </Link>
        }
        title={comparison.title}
        description={`Created ${formatDateTime(comparison.createdAt)}. Values come only from each investigation’s own sources.`}
      />

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-surface-muted text-left">
              <tr>
                <th className="w-48 px-4 py-3 text-xs font-medium uppercase tracking-wide text-muted">
                  Criterion
                </th>
                {options.map((o) => (
                  <th key={o.investigationId} className="px-4 py-3 font-semibold">
                    <Link
                      href={`/app/investigations/${o.investigationId}`}
                      className="hover:underline"
                    >
                      {o.label}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.map((row) => (
                <tr key={row.fieldKey} className="align-top">
                  <th scope="row" className="px-4 py-3 text-left font-medium">
                    {row.label}
                    {row.better && (
                      <span className="block text-xs font-normal text-muted">
                        {row.better === 'lower' ? 'Lower is better' : 'Higher is better'}
                      </span>
                    )}
                  </th>
                  {row.cells.map((cell) => (
                    <td
                      key={cell.investigationId}
                      className={cn('px-4 py-3', cell.isBest && 'bg-success-soft')}
                    >
                      {cell.display ? (
                        <>
                          <span className={cn('font-medium', cell.isBest && 'text-success')}>
                            {cell.display}
                          </span>
                          {cell.isBest && (
                            <Badge tone="success" className="ml-2">
                              Best
                            </Badge>
                          )}
                        </>
                      ) : (
                        <span className="text-muted">Not found</span>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        {cell.status !== 'SUPPORTED' && cell.display && (
                          <FindingStatusBadge status={cell.status} />
                        )}
                        {cell.findingId && (
                          <Link
                            href={`/app/investigations/${cell.investigationId}?tab=findings#finding-${cell.findingId}`}
                            className="text-accent hover:underline"
                          >
                            Evidence ({cell.sourceIds.length})
                          </Link>
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {result.tradeOffs.map((t) => (
          <Card key={t.investigationId}>
            <CardHeader title={t.label} description="Trade-offs" />
            <dl className="space-y-3 p-4 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-success">
                  Strengths
                </dt>
                <dd>{t.strengths.length ? t.strengths.join(', ') : '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-danger">
                  Weaker on
                </dt>
                <dd>{t.weaknesses.length ? t.weaknesses.join(', ') : '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                  Unknown or disputed
                </dt>
                <dd>{t.unknowns.length ? t.unknowns.join(', ') : '—'}</dd>
              </div>
            </dl>
          </Card>
        ))}
      </div>

      <ul className="mt-6 list-disc space-y-1 pl-5 text-xs text-muted">
        {result.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
        {result.rows.map((r) => r.note).filter(Boolean).length > 0 &&
          [...new Set(result.rows.map((r) => r.note).filter((n): n is string => Boolean(n)))].map(
            (n) => <li key={n}>{n}</li>,
          )}
      </ul>
    </>
  );
}
