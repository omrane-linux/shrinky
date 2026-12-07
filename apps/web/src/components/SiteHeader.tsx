import React from 'react';
import Link from 'next/link';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-ink)] bg-[var(--bg-surface)]/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="font-heading flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text-ink)]"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--accent)] font-mono-num text-xs font-bold text-white"
          >
            S→
          </span>
          <span>ShrinkTo</span>
        </Link>

        <nav aria-label="Primary navigation" className="flex items-center gap-4 sm:gap-6 text-sm font-medium">
          <Link
            href="/pdf-tools"
            className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-ink)]"
          >
            PDF tools
          </Link>
          <Link
            href="/image-tools"
            className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-ink)]"
          >
            Image tools
          </Link>
          <Link
            href="/mcp"
            className="hidden sm:inline-block text-[var(--text-muted)] transition-colors hover:text-[var(--text-ink)]"
          >
            MCP
          </Link>
          <span className="hidden sm:inline-flex items-center rounded-full border border-[var(--border-ink)] bg-[var(--bg-paper)] px-3 py-1 text-xs font-medium text-[var(--text-muted)]">
            Free · No login
          </span>
        </nav>
      </div>
    </header>
  );
}
