import React from 'react';
import Link from 'next/link';
import { buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'Login & Account Dashboard — Coming in Phase 2 | ShrinkTo',
  description: 'User accounts, login, and API key management launch in Phase 2. All current tools are free for everyone without login.',
  path: '/dashboard',
  noIndex: true,
});

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <div className="max-w-2xl space-y-2">
        <span className="inline-block rounded-full border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--text-muted)]">
          Coming in Phase 2
        </span>
        <h1 className="font-heading text-[32px] font-bold">
          Login &amp; accounts launch in Phase 2
        </h1>
        <p className="text-base text-[var(--text-muted)]">
          Right now, every live ShrinkTo tool is 100% free for everyone with no sign-up or login required.
        </p>
      </div>

      <div className="flex flex-wrap gap-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-6">
        <Link
          href="/"
          className="inline-flex min-h-[48px] items-center rounded-[12px] bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:opacity-90"
        >
          Use all tools free
        </Link>
        <Link
          href="/image-tools"
          className="inline-flex min-h-[48px] items-center rounded-[12px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-5 text-sm font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
        >
          Browse image tools
        </Link>
      </div>
    </div>
  );
}
