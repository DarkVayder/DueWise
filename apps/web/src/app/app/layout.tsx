import type { ProvidersHealth, UserProfile } from '@duewise/shared';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Alert, Badge } from '@/components/ui/primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { getActiveWorkspace } from '@/lib/workspace';
import { AppNav } from './app-nav';
import { WorkspaceSwitcher } from './workspace-switcher';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let me: UserProfile;
  let workspaces: Awaited<ReturnType<typeof getActiveWorkspace>>;
  let providers: ProvidersHealth | null = null;
  try {
    me = await apiFetch<UserProfile>('/users/me');
    workspaces = await getActiveWorkspace();
    providers = await apiFetch<ProvidersHealth>('/health/providers').catch(() => null);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Logo />
        <Alert className="mt-6">{err.message}</Alert>
        <form action="/auth/signout" method="post" className="mt-4">
          <Button type="submit" variant="outline" size="sm">
            Sign out
          </Button>
        </form>
      </div>
    );
  }

  const live = providers?.live.available ?? false;

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-border bg-surface px-3 py-4 lg:flex">
        <div className="px-3 pb-5">
          <Logo href="/app" />
        </div>
        <AppNav />
        <div className="mt-auto space-y-2 px-3 pt-6 text-xs text-muted">
          <p>
            Research mode:{' '}
            {live ? (
              <Badge tone="accent">Live available</Badge>
            ) : (
              <Badge tone="warning">Demo only</Badge>
            )}
          </p>
          <p>Duewise organises evidence. It does not give legal, financial or employment advice.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <span className="lg:hidden">
                <Logo href="/app" />
              </span>
              <WorkspaceSwitcher workspaces={workspaces.all} activeId={workspaces.active.id} />
            </div>
            <div className="flex items-center gap-3">
              <span
                className="hidden max-w-[14rem] truncate text-sm text-muted sm:inline"
                title={me.email}
              >
                {me.displayName ?? me.email}
              </span>
              <form action="/auth/signout" method="post">
                <Button type="submit" variant="outline" size="sm">
                  Sign out
                </Button>
              </form>
            </div>
          </div>
          <div className="border-t border-border lg:hidden">
            <AppNav orientation="horizontal" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
