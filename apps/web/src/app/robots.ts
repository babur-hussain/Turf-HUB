import { MetadataRoute } from 'next';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://turfhub.in';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/me/',
          '/owner/',
          '/admin/',
          '/dev/',
          '/api/',
          '/login',
          '/maintenance',
        ],
      },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
