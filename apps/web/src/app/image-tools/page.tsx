import React from 'react';
import Link from 'next/link';
import { getToolSummariesBySection } from '@shrinkto/tools';
import type { ToolGroup } from '@shrinkto/types';
import { ToolSectionGrid } from '@shrinkto/ui';
import { absoluteUrl, buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'All Image Tools — Exact KB Compress & Resize | ShrinkTo',
  description:
    'Compress JPG, PNG, and WebP images to exact KB targets (50 KB, 100 KB, 200 KB), resize pixels, crop, rotate, and convert to PDF locally in your browser.',
  path: '/image-tools',
});

const IMAGE_GROUPS: ToolGroup[] = [
  'Optimize Image',
  'Convert Image',
  'Edit Image',
];

export default function ImageToolsPage() {
  const imageTools = getToolSummariesBySection('image');

  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'All Image Tools — ShrinkTo',
    url: absoluteUrl('/image-tools'),
    description: 'Directory of browser-side image compression, resizing, cropping, rotation, and conversion tools.',
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: imageTools.map((t, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: t.name,
        url: absoluteUrl(`/${t.id}`),
      })),
    },
  };

  return (
    <div className="space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <Link href="/" className="hover:text-[var(--text-ink)]">
              Home
            </Link>
            <span>/</span>
            <span className="font-mono-num text-[var(--text-ink)]">image-tools</span>
          </nav>
          <h1 className="font-heading text-[32px] leading-[1.1] font-bold sm:text-[40px]">
            All Image tools
          </h1>
          <p className="max-w-2xl text-base text-[var(--text-muted)]">
            Shrink photos to exact KB limits, resize pixels, crop, rotate, and convert formats locally in your browser.
          </p>
        </div>

        <Link
          href="/pdf-tools"
          className="inline-flex min-h-[40px] shrink-0 items-center rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
        >
          Switch to PDF tools →
        </Link>
      </div>

      <ToolSectionGrid
        id="image-tools"
        title="Image services"
        subtitle="Select any card to open that image tool."
        tools={imageTools}
        groups={IMAGE_GROUPS}
      />
    </div>
  );
}
