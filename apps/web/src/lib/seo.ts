import type { Metadata } from 'next';

export const LAST_UPDATED_ISO = '2026-12-06';
export const LAST_UPDATED_LABEL = 'December 2026';

export function getSiteUrl(): string {
  const raw = process.env.PUBLIC_SITE_URL || 'http://localhost:3000';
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
  return {
    title: params.title,
    description: params.description,
    alternates: {
      canonical: url,
    },
    robots: params.noIndex
      ? { index: false, follow: false }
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
    },
    twitter: {
      card: 'summary_large_image',
      title: params.title,
      description: params.description,
    },
  };
}
