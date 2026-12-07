import type { MetadataRoute } from 'next';
import { getAllIntentPages, getAllSeoSizePages, getLiveTools } from '@shrinkto/tools';
import { LAST_UPDATED_ISO, absoluteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date(LAST_UPDATED_ISO);

  const staticRoutes = [
    '/',
    '/pdf-tools',
    '/image-tools',
    '/mcp',
    '/blog',
    '/privacy',
    '/terms',
  ].map((path) => ({
    url: absoluteUrl(path),
    lastModified,
  }));

  const liveToolRoutes = getLiveTools().map((tool) => ({
    url: absoluteUrl(`/${tool.id}`),
    lastModified,
  }));

  const seoSizeRoutes = getAllSeoSizePages()
    .filter((page) => page.tool.status === 'live')
    .map((page) => ({
      url: absoluteUrl(`/${page.slug}`),
      lastModified,
    }));

  const intentRoutes = getAllIntentPages().map((page) => ({
    url: absoluteUrl(`/for/${page.slug}`),
    lastModified,
  }));

  return [...staticRoutes, ...liveToolRoutes, ...seoSizeRoutes, ...intentRoutes];
}
