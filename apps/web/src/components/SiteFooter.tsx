import React from 'react';
import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-[var(--border-ink)] bg-[var(--bg-paper)] py-10">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1">
          <p className="font-heading text-base font-semibold text-[var(--text-ink)]">ShrinkTo</p>
          <p className="text-xs text-[var(--text-muted)]">
            Fast PDF and image tools. No sign-up required.
          </p>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[var(--text-muted)]">
          <Link href="/pdf-tools" className="hover:text-[var(--text-ink)]">
            PDF tools
          </Link>
          <Link href="/image-tools" className="hover:text-[var(--text-ink)]">
            Image tools
          </Link>
          <Link href="/mcp" className="hover:text-[var(--text-ink)]">
            MCP &amp; API
          </Link>
          <Link href="/blog" className="hover:text-[var(--text-ink)]">
            Guides
          </Link>
          <Link href="/privacy" className="hover:text-[var(--text-ink)]">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-[var(--text-ink)]">
            Terms &amp; Conditions
          </Link>
        </nav>
      </div>
    </footer>
  );
}
