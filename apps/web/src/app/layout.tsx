import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Duewise — Know before you commit', template: '%s · Duewise' },
  description:
    'Duewise researches, compares and verifies publicly available information so you can make decisions on evidence.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
