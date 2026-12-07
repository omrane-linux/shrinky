import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Clock, UserX, Upload, SlidersHorizontal, Download } from 'lucide-react';
import {
  SERVER_DELETION_PROMISE,
  SERVER_DELETION_SHORT,
  formatMB,
  getAllIntentPages,
  getAllSeoSizePages,
  getToolLimit,
  getToolSummariesBySection,
} from '@shrinkto/tools';
import type { ToolGroup } from '@shrinkto/types';
import { FaqAccordion, ToolSectionGrid } from '@shrinkto/ui';
import { ToolWorkbench } from '@/components/ToolWorkbench';
import {
  LAST_UPDATED_ISO,
  LAST_UPDATED_LABEL,
  absoluteUrl,
  buildPageMetadata,
} from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'ShrinkTo — Free PDF & Image Tools to Exact KB',
  description:
    'Compress images to exact KB limits (50 KB, 100 KB, 200 KB), merge PDFs, resize, crop, and convert files locally in your browser with no sign-up.',
  path: '/',
});

const PDF_GROUPS: ToolGroup[] = [
  'Organize PDF',
  'Optimize PDF',
  'Convert PDF',
  'Edit PDF',
  'PDF Security',
];

const IMAGE_GROUPS: ToolGroup[] = [
  'Optimize Image',
  'Convert Image',
  'Edit Image',
];

const HOME_FAQ = [
  {
    q: 'Do my files leave my computer?',
    a: `Image compression, resizing, cropping, rotation, format conversion, image-to-PDF, and PDF merging run locally inside your browser. ${SERVER_DELETION_PROMISE}`,
  },
  {
    q: 'How does exact-KB compression work?',
    a: 'Pick a target like Under 50 KB or Under 200 KB. ShrinkTo runs up to 8 binary-search quality passes to keep the sharpest image that stays under your limit.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. Free tools work immediately with no sign-up wall.',
  },
];

export default function HomePage() {
  const pdfTools = getToolSummariesBySection('pdf');
  const imageTools = getToolSummariesBySection('image');
  const intentPages = getAllIntentPages();
  const popularSizes = getAllSeoSizePages().slice(0, 8);
  const imageFreeLimit = getToolLimit('compress-image', 'free');
  const pdfFreeLimit = getToolLimit('compress-pdf', 'free');
  const heavyFreeLimit = getToolLimit('pdf-to-word', 'free');

  const webAppJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'ShrinkTo',
    url: absoluteUrl('/'),
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript and HTML5 Canvas support',
    dateModified: LAST_UPDATED_ISO,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'INR',
    },
    featureList: [
      'Compress JPG, PNG, and WebP images to exact KB limits (20 KB to 1 MB) in-browser',
      'Crop images visually by pixel coordinates, resize by pixels or percentage, and rotate/flip with live preview',
      'Upscale images 2x–4x using Lanczos-3 + Contrast-Adaptive Sharpening, remove backgrounds, watermark, and redact regions',
      'Merge, split, rotate, organize, crop, repair, OCR, and compress PDFs and DOCX files locally in-browser',
    ],
  };

  return (
    <div className="space-y-14 sm:space-y-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppJsonLd) }}
      />

      {/* 1. Hero + Dropzone */}
      <section className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl space-y-2">
            <h1 className="font-heading text-[32px] leading-[1.08] font-bold sm:text-[44px]">
              Compress, convert and edit files. Free.
            </h1>
            <p className="text-base text-[var(--text-muted)]">
              Drop a file to start right away — up to {formatMB(imageFreeLimit.perFileMB)} free, no sign-up.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/pdf-tools"
              className="inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
            >
              PDF tools ({pdfTools.length})
            </Link>
            <Link
              href="/image-tools"
              className="inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--text-ink)]"
            >
              Image tools ({imageTools.length})
            </Link>
          </div>
        </div>

        <ToolWorkbench showQuickChips />

        {/* Trust Strip */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-[var(--border-ink)] py-3 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
            Browser tools never upload your files
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-[var(--text-ink)]" aria-hidden="true" />
            {SERVER_DELETION_SHORT}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <UserX className="h-4 w-4 text-[var(--text-ink)]" aria-hidden="true" />
            No sign-up needed
          </span>
        </div>
      </section>

      {/* 2. Section 1: PDF Services */}
      <ToolSectionGrid
        id="pdf-tools"
        title="PDF tools"
        subtitle="Merge, split, compress, convert, edit, sign, and secure PDF documents."
        tools={pdfTools}
        groups={PDF_GROUPS}
      />

      {/* Divider between PDF and Image sections */}
      <div className="border-t border-[var(--border-ink)]" />

      {/* 3. Section 2: Image Services */}
      <ToolSectionGrid
        id="image-tools"
        title="Image tools"
        subtitle="Compress to exact KB limits, resize pixels, crop, rotate, and convert formats."
        tools={imageTools}
        groups={IMAGE_GROUPS}
      />

      {/* 4. Popular for forms + Exact-size targets */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5">
          <h2 className="font-heading text-xl font-bold">Popular for forms</h2>
          <p className="text-sm text-[var(--text-muted)]">
            Pre-configured KB limits for Indian exam, ID, and passport portals.
          </p>
          <ul className="divide-y divide-[var(--border-ink)] pt-1">
            {intentPages.map((page) => (
              <li key={page.slug}>
                <Link
                  href={`/for/${page.slug}`}
                  className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm font-medium text-[var(--text-ink)] hover:text-[var(--accent)]"
                >
                  <span>{page.h1}</span>
                  <span className="font-mono-num shrink-0 text-xs text-[var(--text-muted)]">
                    ≤ {page.defaultTargetKB} KB
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5">
          <h2 className="font-heading text-xl font-bold">Exact-size targets</h2>
          <p className="text-sm text-[var(--text-muted)]">
            Jump straight to a pre-set KB limit.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            {popularSizes.map((seo) => (
              <Link
                key={seo.slug}
                href={`/${seo.slug}`}
                className="font-mono-num inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-paper)] px-3 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
              >
                {seo.slug}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 5. How it works */}
      <section className="space-y-4">
        <h2 className="font-heading text-2xl font-bold">How it works</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4">
            <Upload className="mb-3 h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <h3 className="font-heading text-base font-semibold">1. Drop or paste a file</h3>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              ShrinkTo reads the file type and shows only the actions that fit.
            </p>
          </div>
          <div className="rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4">
            <SlidersHorizontal className="mb-3 h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <h3 className="font-heading text-base font-semibold">2. Tap a preset or limit</h3>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Choose 50 KB, 100 KB, 200 KB, pixel sizes, or a custom number.
            </p>
          </div>
          <div className="rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4">
            <Download className="mb-3 h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <h3 className="font-heading text-base font-semibold">3. Download &amp; check size</h3>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Compare before and after sizes in KB and save with your original filename.
            </p>
          </div>
        </div>
      </section>

      {/* 6. GEO / AI-Search Overview & Spec Table */}
      <section className="space-y-6 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-7">
        <div className="space-y-3">
          <h2 className="font-heading text-2xl font-bold">
            What is ShrinkTo and how does exact-KB compression work?
          </h2>
          <p className="text-sm leading-relaxed text-[var(--text-muted)]">
            ShrinkTo is a free, browser-first PDF and image utility platform built for hitting strict file-size and format requirements without installing desktop software or creating an account. When you select an exact size limit such as 50 KB, 100 KB, or 200 KB, ShrinkTo runs a deterministic binary search across JPEG/WebP quality levels from 95 down to 10 (converging in at most 8 passes) to preserve the highest visual clarity that fits under your byte ceiling. If quality reduction alone cannot reach the target, it scales dimensions down in 10% increments until the target is met or a 200 px longest-side readability floor is reached. Core image tools and PDF merging run directly in your browser using HTML5 Canvas and <code className="font-mono-num text-xs text-[var(--text-ink)]">pdf-lib</code>, keeping files on your device.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-ink-strong)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-2.5 pr-4 font-semibold">Workflow</th>
                <th className="py-2.5 pr-4 font-semibold">Execution</th>
                <th className="py-2.5 pr-4 font-semibold">Free File Limit</th>
                <th className="py-2.5 pr-4 font-semibold">Retention</th>
                <th className="py-2.5 font-semibold">Sign-up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-ink)] text-[var(--text-ink)]">
              <tr>
                <td className="py-3 pr-4 font-medium">Image Compress, Resize, Crop, Rotate, Convert</td>
                <td className="py-3 pr-4 text-[var(--text-muted)]">100% in-browser</td>
                <td className="font-mono-num py-3 pr-4">{formatMB(imageFreeLimit.perFileMB)}</td>
                <td className="py-3 pr-4 text-[var(--text-muted)]">Never uploaded</td>
                <td className="py-3">None</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium">Merge PDF, Compress PDF &amp; Image to PDF</td>
                <td className="py-3 pr-4 text-[var(--text-muted)]">100% in-browser</td>
                <td className="font-mono-num py-3 pr-4">{formatMB(pdfFreeLimit.perFileMB)} / file</td>
                <td className="py-3 pr-4 text-[var(--text-muted)]">Never uploaded</td>
                <td className="py-3">None</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium">Server Document &amp; Conversion Pipelines (Coming soon)</td>
                <td className="py-3 pr-4 text-[var(--text-muted)]">Phase 2 isolated workers</td>
                <td className="font-mono-num py-3 pr-4">
                  {formatMB(heavyFreeLimit.perFileMB)}–{formatMB(pdfFreeLimit.perFileMB)}
                </td>
                <td className="py-3 pr-4 text-[var(--text-muted)]">{SERVER_DELETION_SHORT}</td>
                <td className="py-3">Phase 2</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Last updated: <time dateTime={LAST_UPDATED_ISO}>{LAST_UPDATED_LABEL}</time>
        </p>
      </section>

      {/* 7. FAQ */}
      <section className="space-y-4">
        <h2 className="font-heading text-2xl font-bold">Questions</h2>
        <FaqAccordion items={HOME_FAQ} />
      </section>
    </div>
  );
}
