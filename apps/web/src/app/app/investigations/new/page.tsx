import type { Metadata } from 'next';
import Link from 'next/link';
import { INVESTIGATION_CATEGORIES, type ProvidersHealth, type UserProfile } from '@duewise/shared';
import { Alert, PageHeader } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { countryOptions } from '@/lib/format';
import { getActiveWorkspace } from '@/lib/workspace';
import { NewInvestigationForm } from './new-investigation-form';

export const metadata: Metadata = { title: 'New investigation' };

export default async function NewInvestigationPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  const { active } = await getActiveWorkspace();
  const [me, providers] = await Promise.all([
    apiFetch<UserProfile>('/users/me'),
    apiFetch<ProvidersHealth>('/health/providers'),
  ]);

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/app/investigations" className="hover:text-foreground">
            ← Investigations
          </Link>
        }
        title="New investigation"
        description={`Creates the investigation in ${active.name}. Research runs in the background; you can leave the page.`}
      />
      {active.role === 'VIEWER' ? (
        <Alert>You have view-only access to this workspace and cannot create investigations.</Alert>
      ) : (
        <NewInvestigationForm
          workspaceId={active.id}
          initialCategory={
            INVESTIGATION_CATEGORIES.some((c) => c.key === category)
              ? (category as string)
              : 'company'
          }
          preferences={me.preferences}
          liveAvailable={providers.live.available}
          liveReason={providers.live.disabledReason}
          samples={providers.demo.datasets.map((d) => ({
            category: d.category,
            query: d.sampleQuery,
          }))}
          countries={countryOptions()}
        />
      )}
    </>
  );
}
