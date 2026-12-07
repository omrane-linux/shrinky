import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAllIntentPages, getIntentPageBySlug } from '@shrinkto/tools';
import { FaqAccordion } from '@shrinkto/ui';
import { ToolWorkbench } from '@/components/ToolWorkbench';
import {
  LAST_UPDATED_ISO,
  LAST_UPDATED_LABEL,
  absoluteUrl,
  buildPageMetadata,
} from '@/lib/seo';

interface IntentProps {
  params: Promise<{ exam: string }>;
}

export function generateStaticParams() {
  return getAllIntentPages().map((p) => ({ exam: p.slug }));
}

export async function generateMetadata({ params }: IntentProps): Promise<Metadata> {
  const { exam } = await params;
  const page = getIntentPageBySlug(exam);
  if (!page) return {};
  const title = page.title.replace(' — ShrinkTo', ' | ShrinkTo');
  const trimmedTitle = title.length > 60 ? `${title.slice(0, 59).trimEnd()}…` : title;
  const trimmedDesc =
    page.description.length > 158
      ? `${page.description.slice(0, 157).trimEnd()}…`
      : page.description;

  return buildPageMetadata({
    title: trimmedTitle,
    description: trimmedDesc,
    path: `/for/${page.slug}`,
  });
}

export default async function IntentPage({ params }: IntentProps) {
  const { exam } = await params;
  const page = getIntentPageBySlug(exam);
  if (!page) notFound();

  const otherIntents = getAllIntentPages().filter((p) => p.slug !== page.slug);
  const pageUrl = absoluteUrl(`/for/${page.slug}`);

  const webAppJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: `ShrinkTo — ${page.h1}`,
    url: pageUrl,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    dateModified: LAST_UPDATED_ISO,
    description: page.description,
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
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Image tools', item: absoluteUrl('/image-tools') },
      { '@type': 'ListItem', position: 3, name: page.h1, item: pageUrl },
    ],
  };

  const faqJsonLd =
    page.faq.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: page.faq.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
          })),
        }
      : null;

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
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <Link href="/" className="hover:text-[var(--text-ink)]">
            Home
          </Link>
          <span>/</span>
          <Link href="/image-tools" className="hover:text-[var(--text-ink)]">
            Image tools
          </Link>
          <span>/</span>
          <span className="font-mono-num text-[var(--text-ink)]">for/{page.slug}</span>
        </nav>
        <h1 className="font-heading text-[32px] leading-[1.1] font-bold sm:text-[42px]">
          {page.h1}
        </h1>
        <p className="max-w-2xl text-base text-[var(--text-muted)]">{page.description}</p>
      </div>

      <ToolWorkbench
        initialToolId={page.toolId}
        initialTargetKB={page.defaultTargetKB}
        initialMaxWidth={page.maxWidth}
        initialMaxHeight={page.maxHeight}
      />

      <section className="space-y-4 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <h2 className="font-heading text-xl font-bold">
          What are the file requirements and how does ShrinkTo format it?
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-muted)]">
          This page pre-selects a <span className="font-mono-num font-medium text-[var(--text-ink)]">{page.defaultTargetKB} KB</span> ceiling{page.maxWidth && page.maxHeight ? ` and ${page.maxWidth}×${page.maxHeight} px bounding dimensions` : ''} so your photo or scan fits portal validation rules on the first try. Everything runs locally in your browser without uploading sensitive identity documents.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-ink-strong)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-2 pr-4 font-semibold">Requirement</th>
                <th className="py-2 font-semibold">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-ink)]">
              {page.requirements.map((req) => (
                <tr key={req.label}>
                  <td className="py-2.5 pr-4 text-[var(--text-muted)]">{req.label}</td>
                  <td className="font-mono-num py-2.5 font-medium text-[var(--text-ink)]">
                    {req.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Last updated: <time dateTime={LAST_UPDATED_ISO}>{LAST_UPDATED_LABEL}</time>
        </p>
      </section>

      {otherIntents.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-lg font-bold">Other form presets</h2>
          <div className="flex flex-wrap gap-2">
            {otherIntents.map((other) => (
              <Link
                key={other.slug}
                href={`/for/${other.slug}`}
                className="inline-flex min-h-[40px] items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-ink)] hover:border-[var(--text-ink)]"
              >
                {other.h1}
              </Link>
            ))}
          </div>
        </section>
      )}

      {page.faq.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-bold">Frequently asked</h2>
          <FaqAccordion items={page.faq} />
        </section>
      )}
    </div>
  );
}
