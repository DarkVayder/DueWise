import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Features' };

const features = [
  {
    title: 'Six investigation categories',
    body: 'Companies, products, properties, jobs and opportunities, services, and general claims, each with its own search templates and extraction rules.',
  },
  {
    title: 'Claim verification',
    body: 'State a claim such as “founded in 2015” and see which sources support it, which contradict it, and which say nothing.',
  },
  {
    title: 'Evidence explorer',
    body: 'Every finding lists the sources behind it with the exact sentence quoted, so you can judge context yourself.',
  },
  {
    title: 'Warning signs',
    body: 'Flags patterns such as payment by gift card, pressure to pay quickly, messaging-app contact or several lookalike websites.',
  },
  {
    title: 'Side-by-side comparison',
    body: 'Compare options on shared criteria. “Best” is only marked where the evidence is comparable and not disputed.',
  },
  {
    title: 'Versioned reports',
    body: 'Each run produces an immutable report version with numbered sources and limitations. Export as PDF or Markdown.',
  },
  {
    title: 'Team workspaces',
    body: 'Share investigations with colleagues using owner, admin, member and viewer roles. Personal workspaces stay private.',
  },
  {
    title: 'Local and global',
    body: 'Focus research on a country such as Nigeria or Kenya, or keep it global.',
  },
  {
    title: 'Credit protection',
    body: 'Live research is metered, capped per day and per user, reused when recent, and switches off automatically if credits run out. Demo data keeps working.',
  },
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Features</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        Built for people who need to check before they commit, and want to see the evidence for
        themselves.
      </p>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <li key={f.title} className="rounded-lg border border-border bg-surface p-5">
            <h2 className="font-semibold">{f.title}</h2>
            <p className="mt-2 text-sm text-muted">{f.body}</p>
          </li>
        ))}
      </ul>
      <div className="mt-10">
        <Button asChild>
          <Link href="/signup">Create a free account</Link>
        </Button>
      </div>
    </div>
  );
}
