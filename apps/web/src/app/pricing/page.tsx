import React from 'react';
import Link from 'next/link';
import { formatMB, getMaxPerFileMB } from '@shrinkto/tools';
import { buildPageMetadata } from '@/lib/seo';

const freeMaxLabel = formatMB(getMaxPerFileMB('free'));

export const metadata = buildPageMetadata({
  title: 'Free for Everyone — Phase 1 | ShrinkTo',
  description: `All live browser PDF, image, and DOCX tools are free for everyone up to ${freeMaxLabel} per file with no login required. Accounts and Pro plans arrive in Phase 2.`,
  path: '/pricing',
});

export default function PricingPage() {
  return (
    <div className="space-y-8">
      <div className="max-w-2xl space-y-2">
        <h1 className="font-heading text-[32px] font-bold sm:text-[42px]">
          Free for everyone right now
        </h1>
        <p className="text-base text-[var(--text-muted)]">
          Accounts, login, and paid plans are saved for Phase 2. Every live PDF, image, and Word tool works completely free with zero sign-up.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-[12px] border border-[var(--accent)] bg-[var(--bg-surface)] p-6">
          <div className="space-y-3">
            <span className="inline-block rounded-full border border-[var(--success)]/30 bg-[var(--success-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)]">
              Active now
            </span>
            <h2 className="font-heading text-2xl font-bold text-[var(--text-ink)]">
              Free (No login needed)
            </h2>
            <p className="font-mono-num text-3xl font-bold text-[var(--text-ink)]">Rs 0</p>
            <ul className="space-y-2 pt-2 text-sm text-[var(--text-muted)]">
              <li>• All 20 live PDF, image &amp; DOCX tools</li>
              <li>• Up to {freeMaxLabel} per file in your browser</li>
              <li>• Exact-KB compression, crop, resize, rotate, merge, split &amp; OCR</li>
              <li>• Files stay on your device — zero upload required</li>
            </ul>
          </div>
          <Link
            href="/"
            className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-[12px] bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:opacity-90"
          >
            Start using free
          </Link>
        </div>

        <div className="flex flex-col justify-between rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-6 opacity-85">
          <div className="space-y-3">
            <span className="inline-block rounded-full border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
              Coming in Phase 2
            </span>
            <h2 className="font-heading text-2xl font-bold text-[var(--text-ink)]">
              Accounts, Pro &amp; API
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              User login, saved API keys, hosted Office/PDF conversions, and higher server quotas will launch in Phase 2.
            </p>
            <ul className="space-y-2 pt-2 text-sm text-[var(--text-muted)]">
              <li>• Login &amp; usage dashboard</li>
              <li>• Server-side PDF ↔ Word / Excel / PowerPoint</li>
              <li>• Hosted REST API &amp; MCP keys</li>
            </ul>
          </div>
          <Link
            href="/pdf-tools"
            className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-[12px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
          >
            Browse live tools
          </Link>
        </div>
      </div>
    </div>
  );
}
