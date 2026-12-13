import { MetadataRoute } from 'next';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';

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
          '/checkout/',
          '/m/',
          '/overlay/',
          '/tv',
          '/login',
          '/maintenance',
        ],
      },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
