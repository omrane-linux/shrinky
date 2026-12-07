import React from 'react';
import { SERVER_DELETION_PROMISE } from '@shrinkto/tools';
import { buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'Privacy Policy | ShrinkTo',
  description:
    'Learn how ShrinkTo processes image and PDF files locally in your browser and deletes server-processed files right after download (10 minutes max).',
  path: '/privacy',
});

export default function PrivacyPage() {
  return (
    <article className="max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="font-heading text-[32px] font-bold">Privacy Policy</h1>
        <p className="text-xs text-[var(--text-muted)]">Last updated: December 2026</p>
      </div>

      <section className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
        <h2 className="font-heading text-lg font-semibold text-[var(--text-ink)]">
          1. Browser tools never upload your files
        </h2>
        <p>
          Client-side tools — including image compression, resizing, cropping, rotation, format conversion, image-to-PDF, and PDF merging — execute locally inside your browser. Your files do not leave your device.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
        <h2 className="font-heading text-lg font-semibold text-[var(--text-ink)]">
          2. Server tools delete files immediately
        </h2>
        <p>
          {SERVER_DELETION_PROMISE} Input files are removed from worker disk and object storage the moment processing finishes, and a 2-minute sweeper purges any expired objects.
        </p>
      </section>

      <section className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
        <h2 className="font-heading text-lg font-semibold text-[var(--text-ink)]">
          3. Zero file logging
        </h2>
        <p>
          We never log file contents or store uploaded file names in analytics, database rows, or application logs beyond the active job lifetime.
        </p>
      </section>
    </article>
  );
}
