import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
import { BUSINESS } from '@/lib/seed';

export const metadata: Metadata = {
  title: `AI Voice Receptionist — ${BUSINESS.name}`,
  description: 'A browser voice receptionist that books, reschedules and cancels through validated tools, answers only from company documents with citations, and hands off to a human.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <header className="border-b border-border bg-white/80 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-sm font-bold text-white">M</span>
              <span className="leading-tight">
                <span className="block text-sm font-semibold">{BUSINESS.name}</span>
                <span className="block text-xs text-muted-foreground">AI voice receptionist demo</span>
              </span>
            </Link>
            <nav className="flex items-center gap-1 text-sm">
              <Link className="rounded-md px-3 py-1.5 hover:bg-muted" href="/">Call</Link>
              <Link className="rounded-md px-3 py-1.5 hover:bg-muted" href="/dashboard">Dashboard</Link>
              <Link className="rounded-md px-3 py-1.5 hover:bg-muted" href="/settings">Settings</Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
