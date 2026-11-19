import type { Metadata } from 'next';
import Link from 'next/link';
import { ReportView } from '@/components/report-view';
import { Button } from '@/components/ui/button';
import { EXAMPLE_REPORT } from './example-report';

export const metadata: Metadata = { title: 'Example report' };

export default function ExamplesPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Example report</h1>
      <p className="mt-4 text-muted">
        This is real output from the Duewise evidence engine, run on a bundled demo dataset about{' '}
        <strong>Northwind Analytics, a fictional company</strong>. All of its websites are invented
        and use the reserved <code>.example</code> domain. Sign up to run this and other samples
        yourself, or research real subjects when live research is enabled.
      </p>
      <div className="mt-8">
        <ReportView report={EXAMPLE_REPORT} version={1} createdAt={EXAMPLE_REPORT.generatedAt} />
      </div>
      <div className="mt-8 flex gap-3">
        <Button asChild>
          <Link href="/signup">Run it yourself</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/product">How it works</Link>
        </Button>
      </div>
    </div>
  );
}
