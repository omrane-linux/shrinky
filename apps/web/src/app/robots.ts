import type { MetadataRoute } from 'next';
import { absoluteUrl, getSiteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteUrl();
  const host = new URL(baseUrl).host;

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/llms.txt', '/llms-full.txt'],
        disallow: ['/api/', '/dashboard', '/pricing'],
      },
      {
        userAgent: [
          'Googlebot',
          'Bingbot',
          'Google-Extended',
          'GPTBot',
          'OAI-SearchBot',
          'ChatGPT-User',
          'ClaudeBot',
          'anthropic-ai',
          'Claude-SearchBot',
          'PerplexityBot',
          'Applebot-Extended',
          'cohere-ai',
          'meta-externalagent',
          'Amazonbot',
        ],
        allow: ['/', '/llms.txt', '/llms-full.txt'],
        disallow: ['/api/', '/dashboard', '/pricing'],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
    host,
  };
}
