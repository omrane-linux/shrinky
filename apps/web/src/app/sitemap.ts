import type { MetadataRoute } from 'next';
import { getAllIntentPages, getAllSeoSizePages, getAllTools } from '@shrinkto/tools';
import { LAST_UPDATED_ISO, getSiteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getSiteUrl();
  const lastModified = new Date(LAST_UPDATED_ISO);

  const staticRoutes = [
    { path: '', freq: 'weekly' as const, priority: 1.0 },
    { path: '/pdf-tools', freq: 'weekly' as const, priority: 0.95 },
    { path: '/image-tools', freq: 'weekly' as const, priority: 0.95 },
    { path: '/mcp', freq: 'monthly' as const, priority: 0.8 },
    { path: '/blog', freq: 'monthly' as const, priority: 0.7 },
    { path: '/privacy', freq: 'yearly' as const, priority: 0.5 },
    { path: '/terms', freq: 'yearly' as const, priority: 0.5 },
  ].map((item) => ({
    url: `${baseUrl}${item.path}`,
    lastModified,
    changeFrequency: item.freq,
    priority: item.priority,
  }));

  const toolRoutes = getAllTools().map((tool) => ({
    url: `${baseUrl}/${tool.id}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: tool.status === 'live' ? 0.9 : 0.75,
  }));

  const seoSizeRoutes = getAllSeoSizePages().map((page) => ({
    url: `${baseUrl}/${page.slug}`,
    lastModified,
    changeFrequency: 'monthly' as const,
    priority: 0.8,
  }));

  const intentRoutes = getAllIntentPages().map((page) => ({
    url: `${baseUrl}/for/${page.slug}`,
    lastModified,
    changeFrequency: 'monthly' as const,
    priority: 0.85,
  }));

  return [...staticRoutes, ...toolRoutes, ...seoSizeRoutes, ...intentRoutes];
}
