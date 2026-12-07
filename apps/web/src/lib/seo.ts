import type { Metadata } from 'next';

export const DEFAULT_SITE_URL = 'https://shrinkto.loopwave.me';
export const LAST_UPDATED_ISO = '2026-12-07';
export const LAST_UPDATED_LABEL = 'December 2026';

export function getSiteUrl(): string {
  const raw = process.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL;
  return raw.replace(/\/+$/, '');
}

export function absoluteUrl(path = ''): string {
  const base = getSiteUrl();
  if (!path || path === '/') return base;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function buildPageMetadata(params: {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}): Metadata {
  const url = absoluteUrl(params.path);
  const ogImage = absoluteUrl('/opengraph-image');

  return {
    title: params.title,
    description: params.description,
    alternates: {
      canonical: url,
      types: {
        'text/plain': absoluteUrl('/llms.txt'),
      },
    },
    robots: params.noIndex
      ? { index: false, follow: true }
      : {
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
      title: params.title,
      description: params.description,
      url,
      locale: 'en_US',
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: 'ShrinkTo — Free PDF & Image Compression Tools',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: params.title,
      description: params.description,
      images: [ogImage],
    },
  };
}
