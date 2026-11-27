import { NextRequest, NextResponse } from 'next/server';
import { INDIA_CITIES_INDEX } from '@/lib/location/india-cities';

export const dynamic = 'force-dynamic';

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const latStr = searchParams.get('lat');
  const lonStr = searchParams.get('lon');

  if (!latStr || !lonStr) {
    return NextResponse.json({ error: 'Missing coordinates' }, { status: 400 });
  }

  const lat = parseFloat(latStr);
  const lon = parseFloat(lonStr);

  if (isNaN(lat) || isNaN(lon)) {
    return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 });
  }

  // 1. Try Photon reverse geocode
  const photonBase = (process.env.PHOTON_API_URL || 'https://photon.komoot.io').replace(/\/$/, '');
  const photonUrl = `${photonBase}/reverse?lat=${lat}&lon=${lon}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const res = await fetch(photonUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'TurfHost-LocationService/1.0 (production-osm)',
        Accept: 'application/json',
      },
      next: { revalidate: 86400 },
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      const feat = data.features?.[0];
      const props = feat?.properties;
      const cityName = props?.city || props?.town || props?.district || props?.name;
      if (cityName) {
        return NextResponse.json({
          city: cityName,
          state: props?.state,
          country: props?.country || 'India',
          latitude: lat,
          longitude: lon,
          source: 'osm_reverse',
        });
      }
    }
  } catch {
    // Fall through to nearest index match
  }

  // 2. Fallback: Find nearest city in India index using Haversine distance
  let nearestCity = INDIA_CITIES_INDEX[0]!;
  let minDistance = calculateDistanceKm(lat, lon, nearestCity.latitude, nearestCity.longitude);

  for (let i = 1; i < INDIA_CITIES_INDEX.length; i++) {
    const candidate = INDIA_CITIES_INDEX[i]!;
    const dist = calculateDistanceKm(lat, lon, candidate.latitude, candidate.longitude);
    if (dist < minDistance) {
      minDistance = dist;
      nearestCity = candidate;
    }
  }

  return NextResponse.json({
    city: nearestCity.city,
    state: nearestCity.state,
    country: nearestCity.country,
    latitude: lat,
    longitude: lon,
    distanceKm: Math.round(minDistance),
    source: 'nearest_index',
  });
}
