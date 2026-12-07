import React from 'react';
import { RATE_LIMITS, formatMB, getMaxPerFileMB } from '@shrinkto/tools';
import { buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'Terms & Conditions | ShrinkTo',
  description:
    'Terms and conditions governing the use of ShrinkTo web tools, file limits, output verification, and developer API services.',
  path: '/terms',
});

export default function TermsPage() {
  const maxFreeFile = formatMB(getMaxPerFileMB('free'));
  const freeDailyJobs = RATE_LIMITS.free.jobsPerDay;

  return (
    <article className="max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="font-heading text-[32px] font-bold">Terms &amp; Conditions</h1>
        <p className="text-xs text-[var(--text-muted)]">Last updated: December 2026</p>
      </div>

      <section className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
        <h2 className="font-heading text-lg font-semibold text-[var(--text-ink)]">
          1. Use of tools
        </h2>
        <p>
          ShrinkTo provides PDF and image compression, conversion, and editing utilities on an as-is basis. You retain full ownership and responsibility for any files you process.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
        <h2 className="font-heading text-lg font-semibold text-[var(--text-ink)]">
          2. Output verification
        </h2>
        <p>
          Always inspect downloaded files — including page order, readability, and file size — before submitting them to official exam portals, government forms, or third-party systems.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
        <h2 className="font-heading text-lg font-semibold text-[var(--text-ink)]">
          3. Acceptable use &amp; limits
        </h2>
        <p>
          Free web tools support up to {maxFreeFile} per file (depending on tool group) and {freeDailyJobs} jobs per day under fair-use rate limits. Automated scraping, abusive traffic, or uploading unlawful or malicious executables is prohibited.
        </p>
      </section>
    </article>
  );
}
