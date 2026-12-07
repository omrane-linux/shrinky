import React from 'react';
import Link from 'next/link';
import { SERVER_DELETION_PROMISE, getAllIntentPages } from '@shrinkto/tools';
import { buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'Guides & Notes — File Limits, Privacy & Exact-KB Compression | ShrinkTo',
  description:
    'Plain-English guides on hitting strict exam portal KB limits, keeping documents private in the browser, and how ShrinkTo deletes server files immediately.',
  path: '/blog',
});

const ARTICLES = [
  {
    slug: 'ssc-and-exam-photo-limits',
    title: 'How to get a passport photo under 50 KB without making it blurry',
    date: 'December 2026',
    summary:
      'Government and exam portals like SSC, NEET, UPSC, and Passport Seva enforce strict KB caps and JPEG-only uploads. Binary-search quality fitting finds the sharpest JPEG below your target in 8 passes before touching pixel dimensions.',
    href: '/for/ssc-photo-signature',
    cta: 'Open SSC photo preset',
  },
  {
    slug: 'browser-vs-server-privacy',
    title: 'Which tools stay in your browser — and how server deletion works',
    date: 'December 2026',
    summary: `Image compression, resizing, cropping, conversion, and PDF merging run directly inside your browser tab with zero upload. For server-side conversions and heavy OCR, ${SERVER_DELETION_PROMISE}`,
    href: '/privacy',
    cta: 'Read privacy policy',
  },
  {
    slug: 'mcp-for-claude-and-cursor',
    title: 'Using ShrinkTo from Claude and Cursor via streamable HTTP MCP',
    date: 'December 2026',
    summary:
      'Every tool in the ShrinkTo registry exposes an MCP tool with URL-based input, SSRF guards, and exact-KB outputs so coding and document agents can shrink files in one call.',
    href: '/mcp',
    cta: 'View MCP setup',
  },
];

export default function BlogPage() {
  const intents = getAllIntentPages();

  return (
    <div className="space-y-10">
      <div className="max-w-2xl space-y-2">
        <h1 className="font-heading text-[32px] font-bold sm:text-[42px]">
          Guides &amp; notes
        </h1>
        <p className="text-base text-[var(--text-muted)]">
          Practical walkthroughs on file size limits, browser-local processing, and automation.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {ARTICLES.map((post) => (
          <article
            key={post.slug}
            className="flex flex-col justify-between rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5"
          >
            <div className="space-y-2">
              <p className="font-mono-num text-xs text-[var(--text-muted)]">{post.date}</p>
              <h2 className="font-heading text-lg font-bold text-[var(--text-ink)]">
                {post.title}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-muted)]">{post.summary}</p>
            </div>
            <Link
              href={post.href}
              className="mt-5 inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              {post.cta} →
            </Link>
          </article>
        ))}
      </div>

      <section className="space-y-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5">
        <h2 className="font-heading text-xl font-bold">Form-specific checklists</h2>
        <div className="flex flex-wrap gap-2">
          {intents.map((intent) => (
            <Link
              key={intent.slug}
              href={`/for/${intent.slug}`}
              className="inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-paper)] px-3 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
            >
              {intent.h1}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
