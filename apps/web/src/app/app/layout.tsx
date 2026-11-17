import Link from 'next/link';
import type { UserProfile } from '@duewise/shared';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/primitives';
import { ApiError, apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let me: UserProfile | null = null;
  let apiError: string | null = null;
  try {
    me = await apiFetch<UserProfile>('/users/me');
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    apiError = err.message;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Logo href="/app" />
            <nav className="hidden items-center gap-4 text-sm sm:flex">
              <Link href="/app/workspaces" className="text-muted hover:text-foreground">
                Workspaces
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            {me && (
              <span className="hidden max-w-[16rem] truncate text-sm text-muted sm:inline">
                {me.displayName ?? me.email}
              </span>
            )}
            <form action="/auth/signout" method="post">
              <Button type="submit" variant="outline" size="sm">
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {apiError ? <Alert>{apiError}</Alert> : children}
      </main>
    </div>
  );
}
