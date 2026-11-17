import { Logo } from '@/components/logo';
import { Alert, Card } from '@/components/ui/primitives';
import { getSupabaseConfig } from '@/lib/env';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const configured = getSupabaseConfig() !== null;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-8">
        <Logo />
      </div>
      <Card className="w-full max-w-sm p-6">
        {configured ? (
          children
        ) : (
          <Alert>
            Authentication is not configured. Set NEXT_PUBLIC_SUPABASE_URL and
            NEXT_PUBLIC_SUPABASE_ANON_KEY in apps/web/.env.local (see the README).
          </Alert>
        )}
      </Card>
    </div>
  );
}
