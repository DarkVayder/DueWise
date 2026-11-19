import Link from 'next/link';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 max-w-md text-muted">
        The page does not exist, or it belongs to a workspace you are not a member of.
      </p>
      <div className="mt-6 flex gap-3">
        <Button asChild>
          <Link href="/app">Go to dashboard</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Home</Link>
        </Button>
      </div>
    </div>
  );
}
