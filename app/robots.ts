import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/seo';

/**
 * robots.txt. Allow all public routes in production; disallow the cron API
 * surface (and Next internals) so crawlers never hit authenticated endpoints.
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/about', '/media-sources'],
      // `?season=` views are variants of a canonical page: thousands of URLs, each a separate render.
      disallow: ['/api/cron/', '/api/', '/*?season=', '/*&season='],
    },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
