import type { Metadata } from 'next';
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono } from 'next/font/google';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { absoluteUrl, getSiteUrl } from '@/lib/seo';
import './globals.css';

const headingFont = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-heading',
  display: 'swap',
});

const bodyFont = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});

const monoFont = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: 'ShrinkTo — Free PDF & Image Tools to Exact KB',
    template: '%s',
  },
  description:
    'Compress images to exact KB targets (50 KB, 100 KB, 200 KB), merge PDFs, resize, crop, and convert files free in your browser with no sign-up.',
  applicationName: 'ShrinkTo',
  alternates: {
    canonical: getSiteUrl(),
    types: {
      'text/plain': absoluteUrl('/llms.txt'),
    },
  },
  keywords: [
    'compress image to 50kb',
    'compress image to 100kb',
    'compress image to 200kb',
    'merge pdf free',
    'compress pdf',
    'image to pdf',
    'ssc photo size converter',
    'online file compressor',
  ],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },
  openGraph: {
    type: 'website',
    siteName: 'ShrinkTo',
    locale: 'en_US',
    url: getSiteUrl(),
    title: 'ShrinkTo — Free PDF & Image Tools to Exact KB',
    description:
      'Compress images to exact KB targets, merge PDFs, resize, crop, and convert files free in your browser.',
    images: [
      {
        url: absoluteUrl('/opengraph-image'),
        width: 1200,
        height: 630,
        alt: 'ShrinkTo — Free PDF & Image Compression Tools',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ShrinkTo — Free PDF & Image Tools to Exact KB',
    description:
      'Compress images to exact KB targets, merge PDFs, resize, crop, and convert files free in your browser.',
    images: [absoluteUrl('/opengraph-image')],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const siteUrl = getSiteUrl();

  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'ShrinkTo',
    url: siteUrl,
    logo: absoluteUrl('/icon.svg'),
    description:
      'Free, privacy-first PDF and image tools running locally in your browser, with exact-KB compression for forms, documents, and developer workflows.',
  };

  const websiteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'ShrinkTo',
    url: siteUrl,
  };

  return (
    <html
      lang="en"
      className={`${headingFont.variable} ${bodyFont.variable} ${monoFont.variable}`}
    >
      <body className="min-h-screen bg-[#FAF7F2] text-[#16130F]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <SiteHeader />
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
