'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/primitives';

/** Recoverable error state for the authenticated app. Internal details are not shown. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-lg py-12">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <Alert className="mt-4">
        {error.message && !error.message.includes('\n') && error.message.length < 200
          ? error.message
          : 'An unexpected error occurred.'}
      </Alert>
      <p className="mt-3 text-sm text-muted">
        Your data is safe. Try again, or come back in a moment if the service is busy.
        {error.digest ? ` Reference: ${error.digest}` : ''}
      </p>
      <Button className="mt-4" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
