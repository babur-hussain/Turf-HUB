import { NextRequest, NextResponse } from 'next/server';
import { searchIndiaCitiesIndex } from '@/lib/location/india-cities';

export const dynamic = 'force-dynamic';

interface CityOutput {
  city: string;
  state?: string;
  country: 'India';
  latitude?: number;
  longitude?: number;
}

// In-memory cache for fast response times (<1ms for repeated searches)
const cache = new Map<string, { timestamp: number; data: CityOutput[] }>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// India Geographic Bounding Box (Lat: 6.0°N to 38.0°N, Lon: 68.0°E to 98.0°E)
function isWithinIndiaBounds(lat?: number, lon?: number): boolean {
  if (lat === undefined || lon === undefined) return true;
  return lat >= 6.0 && lat <= 38.0 && lon >= 68.0 && lon <= 98.0;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get('q')?.trim() || '';
  const limitParam = parseInt(searchParams.get('limit') || '10', 10);
  const limit = Math.min(Math.max(limitParam, 1), 30);

  if (!query || query.length < 2) {
    return NextResponse.json({ cities: [] });
  }

  const cacheKey = `in_${query.toLowerCase()}_${limit}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return NextResponse.json(
      { cities: cached.data, cached: true },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      },
    );
  }

  const seen = new Set<string>();
  const combinedResults: CityOutput[] = [];

  // 1. Instant local India index search (Zero network overhead, 100% Indian cities)
  const localMatches = searchIndiaCitiesIndex(query, limit);
  for (const item of localMatches) {
    const key = item.city.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combinedResults.push({
        city: item.city,
        state: item.state,
        country: 'India',
        latitude: item.latitude,
        longitude: item.longitude,
      });
    }
  }

  // 2. Query Photon (OpenStreetMap) strictly filtered to India (&countrycode=in)
  const photonBase = (process.env.PHOTON_API_URL || 'https://photon.komoot.io').replace(/\/$/, '');
  const photonUrl = `${photonBase}/api/?q=${encodeURIComponent(
    query,
  )}&countrycode=in&osm_tag=place:city&osm_tag=place:town&osm_tag=place:village&osm_tag=place:municipality&osm_tag=place:suburb&lat=20.5937&lon=78.9629&limit=${limit * 2}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500); // 2.5s strict timeout

    const photonRes = await fetch(photonUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'TurfHost-LocationService/1.0 (production-osm-in)',
        Accept: 'application/json',
      },
      next: { revalidate: 3600 },
    });
    clearTimeout(timeout);

    if (photonRes.ok) {
      const data = await photonRes.json();
      const features = data.features || [];

      for (const feat of features) {
        const props = feat.properties || {};
        const cityName = props.name;
        if (!cityName) continue;

        // STRICT VALIDATION: Must be India ONLY
        const countryCode = props.countrycode?.toUpperCase();
        const countryName = props.country?.toLowerCase();
        const isIndia =
          countryCode === 'IN' ||
          countryName === 'india' ||
          countryName === 'bharat' ||
          countryName === 'republic of india';

        if (!isIndia) continue; // Drop any non-Indian result immediately

        const lat = feat.geometry?.coordinates?.[1];
        const lon = feat.geometry?.coordinates?.[0];

        // Strict coordinates bounding box validation
        if (!isWithinIndiaBounds(lat, lon)) continue;

        const key = cityName.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          combinedResults.push({
            city: cityName,
            state: props.state || props.county || 'India',
            country: 'India',
            latitude: lat,
            longitude: lon,
          });
        }
      }
    }
  } catch {
    // If Photon is slow or down, graceful fallback to local index results
  }

  const finalCities = combinedResults.slice(0, limit);

  // Store in cache
  cache.set(cacheKey, { timestamp: Date.now(), data: finalCities });

  return NextResponse.json(
    { cities: finalCities },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    },
  );
}
