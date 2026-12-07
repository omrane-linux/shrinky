import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  SERVER_DELETION_PROMISE,
  SERVER_DELETION_SHORT,
  formatMB,
  getAllSeoSizePages,
  getAllTools,
  getSeoSizePageBySlug,
  getToolById,
  getToolLimit,
  getToolsBySection,
} from '@shrinkto/tools';
import { FaqAccordion } from '@shrinkto/ui';
import { ToolWorkbench } from '@/components/ToolWorkbench';
import {
  LAST_UPDATED_ISO,
  LAST_UPDATED_LABEL,
  absoluteUrl,
  buildPageMetadata,
} from '@/lib/seo';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  const toolSlugs = getAllTools().map((t) => ({ slug: t.id }));
  const seoSlugs = getAllSeoSizePages().map((p) => ({ slug: p.slug }));
  return [...toolSlugs, ...seoSlugs];
}

function resolveSlug(slug: string) {
  const seoMatch = getSeoSizePageBySlug(slug);
  if (seoMatch) {
    return {
      tool: seoMatch.tool,
      targetKB: seoMatch.targetKB,
      slug,
      isSizePage: true,
    };
  }
  const tool = getToolById(slug);
  if (tool) {
    return {
      tool,
      targetKB: undefined,
      slug,
      isSizePage: false,
    };
  }
  return null;
}

function clampMetaText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolved = resolveSlug(slug);
  if (!resolved) return {};

  const { tool, targetKB, isSizePage } = resolved;
  const sizeLabel = targetKB && targetKB >= 1024 ? `${targetKB / 1024} MB` : `${targetKB} KB`;

  const rawTitle = isSizePage
    ? `${tool.name} Under ${sizeLabel} Online Free | ShrinkTo`
    : tool.seo.title.replace(' — ShrinkTo', ' | ShrinkTo');
  const title = clampMetaText(rawTitle, 60);

  const rawDesc = isSizePage
    ? `Shrink your ${tool.acceptLabel} file under ${sizeLabel} free online. ${tool.clientSide ? 'Runs locally in your browser with zero upload.' : SERVER_DELETION_SHORT + '.'}`
    : `${tool.seo.description} ${tool.clientSide ? 'Runs locally in your browser with zero upload.' : SERVER_DELETION_SHORT + '.'}`;
  const description = clampMetaText(rawDesc, 158);

  return buildPageMetadata({
    title,
    description,
    path: `/${slug}`,
    noIndex: tool.status === 'coming-soon',
  });
}

export default async function ToolOrSeoPage({ params }: PageProps) {
  const { slug } = await params;
  const resolved = resolveSlug(slug);
  if (!resolved) notFound();

  const { tool, targetKB, isSizePage } = resolved;
  const sizeLabel = targetKB && targetKB >= 1024 ? `${targetKB / 1024} MB` : `${targetKB} KB`;
  const sectionPath = tool.section === 'pdf' ? '/pdf-tools' : '/image-tools';
  const sectionLabel = tool.section === 'pdf' ? 'PDF tools' : 'Image tools';

  const h1 = isSizePage ? `${tool.name} under ${sizeLabel}` : tool.seo.h1;
  const subtitle = isSizePage
    ? `Drop your ${tool.acceptLabel} file below to shrink it under ${sizeLabel}.`
    : tool.seo.description;

  const relatedSizes = getAllSeoSizePages()
    .filter((p) => p.tool.id === tool.id && p.slug !== slug)
    .slice(0, 8);

  const siblingTools = getToolsBySection(tool.section)
    .filter((t) => t.id !== tool.id)
    .slice(0, 6);

  const pageUrl = absoluteUrl(`/${slug}`);

  const webAppJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: `ShrinkTo — ${h1}`,
    url: pageUrl,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    dateModified: LAST_UPDATED_ISO,
    description: subtitle,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'INR',
    },
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: absoluteUrl('/'),
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: sectionLabel,
        item: absoluteUrl(sectionPath),
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: h1,
        item: pageUrl,
      },
    ],
  };

  const faqJsonLd =
    tool.seo.faq.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: tool.seo.faq.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
          })),
        }
      : null;

  const executionText = tool.clientSide
    ? 'Runs locally in your browser (files never leave your device)'
    : `Runs on isolated server workers (${SERVER_DELETION_SHORT.toLowerCase()})`;
  const freeLimit = getToolLimit(tool.id, 'free');

  return (
    <div className="space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
      )}

      <div className="space-y-2">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
          <Link href="/" className="hover:text-[var(--text-ink)]">
            Home
          </Link>
          <span>/</span>
          <Link href={sectionPath} className="hover:text-[var(--text-ink)]">
            {sectionLabel}
          </Link>
          <span>/</span>
          <span className="font-mono-num text-[var(--text-ink)]">{slug}</span>
        </nav>

        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-[32px] leading-[1.1] font-bold sm:text-[42px]">
            {h1}
          </h1>
          {tool.status === 'coming-soon' && (
            <span className="rounded-full border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--text-muted)]">
              Coming soon
            </span>
          )}
        </div>
        <p className="max-w-2xl text-base text-[var(--text-muted)]">{subtitle}</p>
      </div>

      {tool.status === 'coming-soon' ? (
        <div className="space-y-4 rounded-[16px] border-2 border-dashed border-[var(--border-ink-strong)] bg-[var(--bg-surface)] p-6 sm:p-8">
          <div className="space-y-1.5">
            <p className="font-heading text-xl font-bold text-[var(--text-ink)]">
              {tool.name} is coming soon
            </p>
            <p className="max-w-xl text-sm text-[var(--text-muted)]">
              This tool launches in Phase 2 alongside server conversion workers and user accounts ({SERVER_DELETION_PROMISE}). All browser-based PDF, image, and DOCX tools are free for everyone right now with no sign-up.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href={sectionPath}
              className="inline-flex min-h-[44px] items-center rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:opacity-90"
            >
              Browse live {sectionLabel}
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
            >
              Back to homepage
            </Link>
          </div>
        </div>
      ) : (
        <ToolWorkbench initialToolId={tool.id} initialTargetKB={targetKB} />
      )}

      {/* Server-rendered GEO answer block + specification table */}
      <section className="space-y-5 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="space-y-2">
          <h2 className="font-heading text-xl font-bold">
            {isSizePage
              ? `How does ShrinkTo ${tool.name.toLowerCase()} under ${sizeLabel}?`
              : `How does ${tool.name} work in ShrinkTo?`}
          </h2>
          <p className="text-sm leading-relaxed text-[var(--text-muted)]">
            {isSizePage
              ? `ShrinkTo's ${tool.name} tool lets you hit a strict ${sizeLabel} upload ceiling without guesswork or account registration. Drop or paste your ${tool.acceptLabel} file above and the runtime searches quality settings in up to 8 binary-search passes so the output stays under ${sizeLabel} while preserving maximum sharpness. If your original file is already smaller than ${sizeLabel}, it returns unchanged without degrading quality.`
              : `${tool.name} lets you process ${tool.acceptLabel} files in seconds with zero sign-up. ${tool.benefit} ${executionText}. Free web usage supports files up to ${formatMB(freeLimit.perFileMB)} (${freeLimit.maxFiles} files per job), displays exact before-and-after byte sizes in kilobytes, and keeps your original filename on download.`}
          </p>
        </div>

        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-[var(--text-muted)]">
          <li>Drop, paste (<kbd className="font-mono-num text-xs text-[var(--text-ink)]">Ctrl+V</kbd>), or select your {tool.acceptLabel} file in the dropzone above.</li>
          <li>
            {isSizePage
              ? `Processing starts immediately targeting under ${sizeLabel}, or tap another preset chip to adjust.`
              : 'Pick a preset option or enter a custom target limit to run automatically.'}
          </li>
          <li>Inspect the before/after size comparison and save your output file.</li>
        </ol>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-ink-strong)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-2 pr-4 font-semibold">Property</th>
                <th className="py-2 font-semibold">Specification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-ink)]">
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Supported formats</td>
                <td className="font-mono-num py-2.5 font-medium">{tool.acceptLabel}</td>
              </tr>
              {isSizePage && (
                <tr>
                  <td className="py-2.5 pr-4 text-[var(--text-muted)]">Target ceiling</td>
                  <td className="font-mono-num py-2.5 font-medium">≤ {sizeLabel}</td>
                </tr>
              )}
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Processing mode</td>
                <td className="py-2.5">{executionText}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Free size limit</td>
                <td className="font-mono-num py-2.5">
                  {formatMB(freeLimit.perFileMB)} per file ({freeLimit.maxFiles} files / {formatMB(freeLimit.perJobTotalMB)} total)
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Last updated: <time dateTime={LAST_UPDATED_ISO}>{LAST_UPDATED_LABEL}</time>
        </p>
      </section>

      {relatedSizes.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-lg font-bold">Other target sizes</h2>
          <div className="flex flex-wrap gap-2">
            {relatedSizes.map((item) => (
              <Link
                key={item.slug}
                href={`/${item.slug}`}
                className="font-mono-num inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
              >
                {item.slug}
              </Link>
            ))}
          </div>
        </section>
      )}

      {siblingTools.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-bold">Related {sectionLabel}</h2>
            <Link href={sectionPath} className="text-xs font-medium text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-ink)]">
              View all {sectionLabel}
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {siblingTools.map((rel) => (
              <Link
                key={rel.id}
                href={`/${rel.id}`}
                className="inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
              >
                {rel.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {tool.seo.faq.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-bold">Frequently asked</h2>
          <FaqAccordion items={tool.seo.faq} />
        </section>
      )}
    </div>
  );
}
