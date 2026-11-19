import type { Metadata } from 'next';
import Link from 'next/link';
import type { Paginated, ReportSummaryView } from '@duewise/shared';
import { ProviderBadge } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Badge, Card, EmptyState, Input, PageHeader } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { categoryLabel, formatDate } from '@/lib/format';
import { getActiveWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Reports' };
const PAGE_SIZE = 20;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { active } = await getActiveWorkspace();
  const q = sp.q?.trim().slice(0, 200) || undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const query = new URLSearchParams({
    workspaceId: active.id,
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  if (q) query.set('q', q);
  const reports = await apiFetch<Paginated<ReportSummaryView>>(`/reports?${query}`);
  const pages = Math.max(1, Math.ceil(reports.total / PAGE_SIZE));
  const link = (p: number) =>
    `/app/reports?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <>
      <PageHeader
        title="Reports"
        description="The latest report of every completed investigation. Earlier versions stay available inside each investigation."
      />
      <form className="mb-4 flex gap-2" role="search">
        <label htmlFor="report-q" className="sr-only">
          Search reports
        </label>
        <Input
          id="report-q"
          name="q"
          defaultValue={q}
          placeholder="Search by investigation title"
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      {reports.items.length === 0 ? (
        <Card>
          <EmptyState
            title={q ? 'No reports match your search' : 'No reports yet'}
            description={
              q
                ? 'Try another title.'
                : 'Reports are generated automatically when research completes.'
            }
          />
        </Card>
      ) : (
        <ul className="space-y-3">
          {reports.items.map((r) => (
            <li key={r.reportId}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/app/investigations/${r.investigationId}?tab=report`}
                      className="font-semibold hover:underline"
                    >
                      {r.title}
                    </Link>
                    <p className="mt-1 text-sm text-muted">{r.headline}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <ProviderBadge mode={r.providerMode} />
                    <Badge>{categoryLabel(r.category)}</Badge>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>
                    v{r.version} · {formatDate(r.createdAt)}
                  </span>
                  {r.findingsByStatus.SUPPORTED > 0 && (
                    <Badge tone="success">{r.findingsByStatus.SUPPORTED} supported</Badge>
                  )}
                  {r.findingsByStatus.CONFLICTING_EVIDENCE > 0 && (
                    <Badge tone="warning">
                      {r.findingsByStatus.CONFLICTING_EVIDENCE} conflicting
                    </Badge>
                  )}
                  {r.findingsByStatus.CONTRADICTED > 0 && (
                    <Badge tone="danger">{r.findingsByStatus.CONTRADICTED} contradicted</Badge>
                  )}
                  {r.findingsByStatus.INSUFFICIENT_EVIDENCE > 0 && (
                    <Badge>{r.findingsByStatus.INSUFFICIENT_EVIDENCE} not found</Badge>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex justify-end gap-2">
          {page > 1 && (
            <Button asChild variant="outline" size="sm">
              <Link href={link(page - 1)}>Previous</Link>
            </Button>
          )}
          {page < pages && (
            <Button asChild variant="outline" size="sm">
              <Link href={link(page + 1)}>Next</Link>
            </Button>
          )}
        </nav>
      )}
    </>
  );
}
