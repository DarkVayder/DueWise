import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';

const steps = [
  {
    title: 'Investigate',
    body: 'Research a company, product, property, job, service or claim across several public sources at once.',
  },
  {
    title: 'Compare',
    body: 'Put options side by side against the same criteria, with the evidence behind every value.',
  },
  {
    title: 'Verify',
    body: 'See which claims are supported, contradicted or simply unproven, and exactly why.',
  },
  {
    title: 'Decide',
    body: 'Get a structured report with numbered sources and its limitations stated plainly.',
  },
];

const uses = [
  'A company before accepting a job offer',
  'A scholarship before paying any “processing fee”',
  'A landlord or agent before sending a deposit',
  'A service provider before paying upfront',
  'Two laptops before buying one',
  'A founding date, price or claim in an advert',
];

export default function LandingPage() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:py-24 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <p className="text-sm font-medium uppercase tracking-wider text-accent">
            Decision intelligence
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
            Know before you commit.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted">
            Duewise gathers publicly available information, turns it into findings you can trace
            back to their sources, surfaces conflicting evidence and tells you honestly what it
            could not confirm.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/signup">Create a free account</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/examples">See an example report</Link>
            </Button>
          </div>
          <p className="mt-4 text-sm text-muted">
            No payment details. Sample investigations run on demo data.
          </p>
        </div>
        <div
          className="rounded-xl border border-border bg-surface p-5 shadow-sm"
          aria-label="Example findings"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Example · fictional company
          </p>
          <ul className="mt-3 divide-y divide-border text-sm">
            <li className="flex items-center justify-between gap-3 py-3">
              <span>Registration number RC-1849203</span>
              <Badge tone="success">Supported</Badge>
            </li>
            <li className="flex items-center justify-between gap-3 py-3">
              <span>Founding year: 2015 vs 2016 vs 2017</span>
              <Badge tone="warning">Conflicting evidence</Badge>
            </li>
            <li className="flex items-center justify-between gap-3 py-3">
              <span>Reports of late salaries</span>
              <Badge tone="info">Partially supported</Badge>
            </li>
            <li className="flex items-center justify-between gap-3 py-3">
              <span>Registration status: active</span>
              <Badge tone="info">Partially supported</Badge>
            </li>
          </ul>
          <p className="mt-2 text-xs text-muted">
            Every finding links to the sentence and source it came from.
          </p>
        </div>
      </section>

      <section className="border-y border-border bg-surface">
        <div className="mx-auto grid max-w-6xl gap-px px-4 py-16 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <div key={s.title} className="p-4">
              <p className="text-xs font-semibold text-muted">0{i + 1}</p>
              <h2 className="mt-1 text-lg font-semibold">{s.title}</h2>
              <p className="mt-2 text-sm text-muted">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-2xl font-semibold tracking-tight">Check before you…</h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {uses.map((u) => (
            <li key={u} className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
              {u}
            </li>
          ))}
        </ul>
        <p className="mt-8 max-w-3xl text-sm text-muted">
          Works for local and international research: focus searches on a country, or keep them
          global. Duewise never presents a polished report as verified truth. Where sources disagree
          or say nothing, it says so.
        </p>
      </section>
    </>
  );
}
