import type { Metadata } from 'next';
import Link from 'next/link';
import {
  INVESTIGATION_CATEGORIES,
  INVESTIGATION_STATUSES,
  type InvestigationView,
  type Paginated,
} from '@duewise/shared';
import { InvestigationStatusBadge, ProviderBadge } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, Input, PageHeader, Select } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { categoryLabel, countryName, formatDate, INVESTIGATION_STATUS } from '@/lib/format';
import { getActiveWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Investigations' };

const PAGE_SIZE = 20;

export default async function InvestigationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; page?: string }>;
}) {
  const params = await searchParams;
  const { active } = await getActiveWorkspace();
  const page = Math.max(1, Number(params.page) || 1);
  const status = (INVESTIGATION_STATUSES as readonly string[]).includes(params.status ?? '')
    ? params.status
    : undefined;
  const category = INVESTIGATION_CATEGORIES.some((c) => c.key === params.category)
    ? params.category
    : undefined;
  const q = params.q?.trim().slice(0, 200) || undefined;

  const query = new URLSearchParams({
    workspaceId: active.id,
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  if (status) query.set('status', status);
  if (category) query.set('category', category);
  if (q) query.set('q', q);
  const result = await apiFetch<Paginated<InvestigationView>>(`/investigations?${query}`);
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const pageLink = (p: number) => {
    const next = new URLSearchParams(query);
    next.delete('workspaceId');
    next.delete('pageSize');
    next.set('page', String(p));
    return `/app/investigations?${next}`;
  };
  const filtered = Boolean(q || status || category);

  return (
    <>
      <PageHeader
        title="Investigations"
        description={`Everything researched in ${active.name}.`}
        actions={
          active.role !== 'VIEWER' && (
            <Button asChild>
              <Link href="/app/investigations/new">New investigation</Link>
            </Button>
          )
        }
      />

      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_11rem_11rem_auto]" role="search">
        <label className="sr-only" htmlFor="filter-q">
          Search
        </label>
        <Input id="filter-q" name="q" defaultValue={q} placeholder="Search titles and questions" />
        <label className="sr-only" htmlFor="filter-status">
          Status
        </label>
        <Select id="filter-status" name="status" defaultValue={status ?? ''}>
          <option value="">All statuses</option>
          {INVESTIGATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {INVESTIGATION_STATUS[s].label}
            </option>
          ))}
        </Select>
        <label className="sr-only" htmlFor="filter-category">
          Category
        </label>
        <Select id="filter-category" name="category" defaultValue={category ?? ''}>
          <option value="">All categories</option>
          {INVESTIGATION_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </Select>
        <div className="flex gap-2">
          <Button type="submit" variant="outline">
            Filter
          </Button>
          {filtered && (
            <Button asChild variant="ghost">
              <Link href="/app/investigations">Clear</Link>
            </Button>
          )}
        </div>
      </form>

      <Card className="overflow-hidden">
        {result.items.length === 0 ? (
          <EmptyState
            title={filtered ? 'No investigations match these filters' : 'No investigations yet'}
            description={
              filtered
                ? 'Try a different search or clear the filters.'
                : 'Create an investigation to research a company, product, property, opportunity, service or claim.'
            }
            action={
              !filtered &&
              active.role !== 'VIEWER' && (
                <Button asChild>
                  <Link href="/app/investigations/new">New investigation</Link>
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Investigation</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Category</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Region</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {result.items.map((i) => (
                  <tr key={i.id} className="hover:bg-surface-muted">
                    <td className="max-w-md px-4 py-3">
                      <Link
                        href={`/app/investigations/${i.id}`}
                        className="font-medium hover:underline"
                      >
                        {i.title}
                      </Link>
                      <p className="truncate text-xs text-muted">{i.query}</p>
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">{categoryLabel(i.category)}</td>
                    <td className="hidden px-4 py-3 md:table-cell">{countryName(i.region)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <InvestigationStatusBadge status={i.status} />
                        <ProviderBadge mode={i.providerMode} />
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-muted sm:table-cell">
                      {formatDate(i.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {pages > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted">
            Page {page} of {pages} · {result.total} investigations
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Button asChild variant="outline" size="sm">
                <Link href={pageLink(page - 1)}>Previous</Link>
              </Button>
            )}
            {page < pages && (
              <Button asChild variant="outline" size="sm">
                <Link href={pageLink(page + 1)}>Next</Link>
              </Button>
            )}
          </div>
        </nav>
      )}
    </>
  );
}
