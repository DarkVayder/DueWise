import Link from 'next/link';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';

const steps = [
  {
    title: 'Investigate',
    body: 'Research a company, product, property, job or claim across many public sources at once.',
  },
  {
    title: 'Compare',
    body: 'Put options side by side against the same criteria, with the evidence behind every cell.',
  },
  {
    title: 'Verify',
    body: 'See which claims are supported, contradicted or simply unproven, and why.',
  },
  {
    title: 'Decide',
    body: 'Get a structured report with sources you can open and limitations stated plainly.',
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Logo />
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link href="/login">Log in</Link>
            </Button>
            <Button asChild>
              <Link href="/signup">Get started</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-20 sm:py-28">
          <p className="text-sm font-medium uppercase tracking-wider text-accent">
            Decision intelligence
          </p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Know before you commit.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">
            Duewise gathers publicly available information, organises it into traceable findings,
            surfaces conflicting evidence and tells you honestly what it could not confirm.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/signup">Create a free account</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </section>

        <section className="border-t border-border bg-surface">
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
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted">
          Duewise organises evidence. It does not replace professional legal, financial or
          employment advice.
        </div>
      </footer>
    </div>
  );
}
