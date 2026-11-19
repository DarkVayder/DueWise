import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'How it works' };

const stages = [
  {
    title: '1. Plan focused searches',
    body: 'Your question becomes a few targeted searches using templates for the category, for example registration, reviews and news for a company. Searches can be focused on a country.',
  },
  {
    title: '2. Choose diverse sources',
    body: 'Results are ranked by relevance and by the kind of site they come from (registries, news, reviews, the subject’s own site, forums), preferring a mix of independent domains.',
  },
  {
    title: '3. Read the pages',
    body: 'Selected pages are retrieved on the server. Search snippets are only used to find pages; they are never treated as evidence.',
  },
  {
    title: '4. Extract facts and warning signs',
    body: 'Category-specific rules pick out facts such as founding year, registration number, price, fees or deadlines, plus patterns associated with scams. Each fact keeps the sentence it came from.',
  },
  {
    title: '5. Weigh the evidence',
    body: 'Facts are compared across sources. Agreement between independent domains is “supported”; one source is “partially supported”; disagreement is “conflicting”; claims that sources state differently are “contradicted”; and anything expected but missing is “insufficient evidence”.',
  },
  {
    title: '6. Write a traceable report',
    body: 'Reports are versioned snapshots with numbered sources, explicit limitations and the method used. Export them as PDF or Markdown.',
  },
];

export default function ProductPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">How Duewise works</h1>
      <p className="mt-4 text-lg text-muted">
        Evidence before conclusions. Duewise uses deterministic, explainable rules instead of a
        black-box AI, so every finding can be checked against the text it came from.
      </p>
      <ol className="mt-10 space-y-6">
        {stages.map((s) => (
          <li key={s.title} className="rounded-lg border border-border bg-surface p-5">
            <h2 className="font-semibold">{s.title}</h2>
            <p className="mt-2 text-sm text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
      <section className="mt-12 rounded-lg bg-surface-muted p-6">
        <h2 className="font-semibold">What Duewise does not do</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>It does not give legal, financial, employment or investment verdicts.</li>
          <li>It does not treat missing information as proof that something is false.</li>
          <li>
            It does not hide uncertainty: confidence describes evidence quality, not the probability
            of truth.
          </li>
          <li>It does not scrape without limits: live research is metered and capped.</li>
        </ul>
      </section>
      <div className="mt-10 flex gap-3">
        <Button asChild>
          <Link href="/signup">Try it free</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/examples">See an example report</Link>
        </Button>
      </div>
    </div>
  );
}
