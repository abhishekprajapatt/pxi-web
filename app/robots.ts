import type { MetadataRoute } from 'next';

const siteUrl = 'https://pxi.prajapatt.tech';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api',
        '/artifacts',
        '/chat',
        '/customize',
        '/login',
        '/projects',
      ],
    },
    sitemap: `${siteUrl}/sitemap-index.xml`,
    host: siteUrl,
  };
}
