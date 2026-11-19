import type { Metadata } from 'next';
import Link from 'next/link';
import type { ComparisonView, InvestigationView, Paginated } from '@duewise/shared';
import { Button } from '@/components/ui/button';
import { Alert, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { categoryLabel, formatDate } from '@/lib/format';
import { getActiveWorkspace } from '@/lib/workspace';
import { CompareForm } from './compare-form';

export const metadata: Metadata = { title: 'Compare' };

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ with?: string }>;
}) {
  const { with: preselect } = await searchParams;
  const { active } = await getActiveWorkspace();
  const [completed, comparisons] = await Promise.all([
    apiFetch<Paginated<InvestigationView>>(
      `/investigations?workspaceId=${active.id}&status=COMPLETED&pageSize=100`,
    ),
    apiFetch<ComparisonView[]>(`/comparisons?workspaceId=${active.id}`),
  ]);

  return (
    <>
      <PageHeader
        title="Compare"
        description="Put completed investigations side by side on the same criteria. Every value links back to its evidence."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="p-5">
          {active.role === 'VIEWER' ? (
            <Alert>You have view-only access and cannot create comparisons.</Alert>
          ) : completed.items.length < 2 ? (
            <EmptyState
              title="You need at least two completed investigations"
              description="Research two options of the same kind first, for example two laptops or two job offers. The Lumen 14 and Corvo 14 samples on the dashboard work well."
              action={
                <Button asChild>
                  <Link href="/app">Go to dashboard</Link>
                </Button>
              }
            />
          ) : (
            <CompareForm
              initial={preselect ? [preselect] : []}
              options={completed.items.map((i) => ({
                id: i.id,
                title: i.title,
                category: i.category,
                categoryLabel: categoryLabel(i.category),
                providerMode: i.providerMode,
              }))}
            />
          )}
        </Card>
        <Card>
          <CardHeader title="Saved comparisons" />
          {comparisons.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">No comparisons yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {comparisons.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/app/comparisons/${c.id}`}
                    className="block px-4 py-3 hover:bg-surface-muted"
                  >
                    <p className="truncate text-sm font-medium">{c.title}</p>
                    <p className="text-xs text-muted">
                      {c.options.length} options · {formatDate(c.createdAt)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
