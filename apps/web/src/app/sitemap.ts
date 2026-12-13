import { MetadataRoute } from 'next';
import { getServerApiClient } from '@/lib/api/server';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';

const CITIES = ['bangalore', 'mumbai', 'delhi', 'hyderabad', 'chennai', 'pune', 'kolkata'];
const SPORTS = ['cricket', 'football', 'badminton', 'pickleball', 'tennis'];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    '',
    '/venues',
    '/for-owners',
    '/about',
    '/contact',
    '/terms',
    '/privacy',
    '/shipping-policy',
    '/refund-policy',
    '/age-suitability',
    '/help',
  ].map(route => ({
    url: `${APP_URL}${route}`,
    lastModified: new Date(),
    changeFrequency: route === '' || route === '/venues' ? 'daily' : 'weekly',
    priority: route === '' ? 1.0 : route === '/venues' ? 0.9 : 0.6,
  }));

  // City SEO routes
  const cityRoutes: MetadataRoute.Sitemap = CITIES.map(city => ({
    url: `${APP_URL}/turf/${city}`,
    lastModified: new Date(),
    changeFrequency: 'daily',
    priority: 0.8,
  }));

  // City + Sport SEO routes
  const citySportRoutes: MetadataRoute.Sitemap = [];
  for (const city of CITIES) {
    for (const sport of SPORTS) {
      citySportRoutes.push({
        url: `${APP_URL}/turf/${city}/${sport}`,
        lastModified: new Date(),
        changeFrequency: 'daily',
        priority: 0.7,
      });
    }
  }

  // Live Venue dynamic routes
  let venueRoutes: MetadataRoute.Sitemap = [];
  try {
    const client = getServerApiClient();
    const sitemapData = await client.venues.getSitemap();
    const venues = Array.isArray(sitemapData) ? sitemapData : sitemapData?.data || [];
    venueRoutes = venues.map((v: { slug: string; updatedAt?: string }) => ({
      url: `${APP_URL}/venues/${v.slug}`,
      lastModified: v.updatedAt ? new Date(v.updatedAt) : new Date(),
      changeFrequency: 'hourly',
      priority: 0.85,
    }));
  } catch {
    // build-time fallback if backend is offline
  }

  return [...staticRoutes, ...cityRoutes, ...citySportRoutes, ...venueRoutes];
}
