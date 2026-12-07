import React from 'react';
import Link from 'next/link';
import { getToolSummariesBySection } from '@shrinkto/tools';
import type { ToolGroup } from '@shrinkto/types';
import { ToolSectionGrid } from '@shrinkto/ui';
import { absoluteUrl, buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'All PDF Tools — Merge, Split & Compress | ShrinkTo',
  description:
    'Merge PDFs in your browser, split pages, compress PDF files, convert Word/Excel/PowerPoint/JPG, sign, unlock, and protect PDFs with no sign-up.',
  path: '/pdf-tools',
});

const PDF_GROUPS: ToolGroup[] = [
  'Organize PDF',
  'Optimize PDF',
  'Convert PDF',
  'Edit PDF',
  'PDF Security',
];

export default function PdfToolsPage() {
  const pdfTools = getToolSummariesBySection('pdf');

  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'All PDF Tools — ShrinkTo',
    url: absoluteUrl('/pdf-tools'),
    description: 'Directory of PDF organization, optimization, conversion, editing, and security tools.',
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: pdfTools.map((t, index) => ({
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
            <span className="font-mono-num text-[var(--text-ink)]">pdf-tools</span>
          </nav>
          <h1 className="font-heading text-[32px] leading-[1.1] font-bold sm:text-[40px]">
            All PDF tools
          </h1>
          <p className="max-w-2xl text-base text-[var(--text-muted)]">
            Every PDF service in one place — organize, optimize, convert, edit, and secure documents.
          </p>
        </div>

        <Link
          href="/image-tools"
          className="inline-flex min-h-[40px] shrink-0 items-center rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
        >
          Switch to Image tools →
        </Link>
      </div>

      <ToolSectionGrid
        id="pdf-tools"
        title="PDF services"
        subtitle="Select any card to open that PDF tool."
        tools={pdfTools}
        groups={PDF_GROUPS}
      />
    </div>
  );
}
