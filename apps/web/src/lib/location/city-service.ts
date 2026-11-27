/**
 * Production Client Service for city searching, geocoding, and auto-detection.
 * Connects to first-party /api/location/* routes backed by Photon (OpenStreetMap)
 * and high-speed in-memory caching.
 */

export interface CitySuggestion {
  city: string;
  state?: string;
  country?: string;
  isLive?: boolean;
  latitude?: number;
  longitude?: number;
}

export interface DetectedLocation {
  city: string;
  state?: string;
  latitude?: number;
  longitude?: number;
  source: 'gps' | 'ip' | 'live_venues';
}

/**
 * Searches cities live using first-party /api/location/cities endpoint
 * (backed by Photon OpenStreetMap + India cities index with LRU caching).
 */
export async function searchLiveCities(
  query: string,
  liveCities: string[] = [],
  signal?: AbortSignal,
): Promise<CitySuggestion[]> {
  const clean = query.trim().toLowerCase();
  const results: CitySuggestion[] = [];
  const seen = new Set<string>();

  // 1. Check matching active/live cities from database
  for (const live of liveCities) {
    if (!clean || live.toLowerCase().includes(clean)) {
      const key = live.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        results.push({
          city: live,
          state: 'Live Arenas Available',
          country: 'India',
          isLive: true,
        });
      }
    }
  }

  // If query is too short, return active live cities
  if (clean.length < 2) {
    return results;
  }

  // 2. Fetch live cities from same-origin API route
  try {
    const res = await fetch(`/api/location/cities?q=${encodeURIComponent(clean)}&limit=12`, {
      signal,
    });
    if (res.ok) {
      const data = await res.json();
      for (const item of data.cities || []) {
        const key = item.city.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          results.push({
            city: item.city,
            state: item.state || 'India',
            country: item.country || 'India',
            latitude: item.latitude,
            longitude: item.longitude,
          });
        }
      }
    }
  } catch (err: unknown) {
    if ((err as Error)?.name !== 'AbortError') {
      console.warn('City search failed, showing available results:', err);
    }
  }

  return results;
}

/**
 * Auto-detects the user's city using browser GPS location or IP geolocation fallback.
 * @param liveCities List of active cities from backend
 * @param preferGps Set to true when user explicitly clicks "Auto-Detect" / "Use Current Location"
 */
export async function detectCurrentLocation(
  liveCities: string[] = [],
  preferGps = false,
): Promise<DetectedLocation> {
  // Helper for GPS reverse geocoding via first-party route
  async function tryGps(): Promise<DetectedLocation | null> {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) return null;

    try {
      const coords = await new Promise<{ latitude: number; longitude: number }>(
        (resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            pos =>
              resolve({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              }),
            err => reject(err),
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 300000 },
          );
        },
      );

      // Reverse geocode via first-party API route
      const revRes = await fetch(
        `/api/location/reverse?lat=${coords.latitude}&lon=${coords.longitude}`,
      );
      if (revRes.ok) {
        const data = await revRes.json();
        if (data.city) {
          return {
            city: data.city,
            state: data.state,
            latitude: coords.latitude,
            longitude: coords.longitude,
            source: 'gps',
          };
        }
      }
    } catch {
      // GPS rejected or timed out
    }
    return null;
  }

  // Helper for IP-based geolocation via first-party route
  async function tryIp(): Promise<DetectedLocation | null> {
    try {
      const res = await fetch('/api/location/detect');
      if (res.ok) {
        const data = await res.json();
        if (data.city) {
          return {
            city: data.city,
            state: data.state,
            latitude: data.latitude,
            longitude: data.longitude,
            source: 'ip',
          };
        }
      }
    } catch {
      // IP service failed
    }
    return null;
  }

  // Execution flow:
  if (preferGps) {
    const gpsRes = await tryGps();
    if (gpsRes) return gpsRes;

    const ipRes = await tryIp();
    if (ipRes) return ipRes;
  } else {
    // Background auto-detection: check if permission already granted
    let permissionGranted = false;
    try {
      if (typeof navigator !== 'undefined' && 'permissions' in navigator) {
        const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        if (status.state === 'granted') {
          permissionGranted = true;
        }
      }
    } catch {
      // ignore
    }

    if (permissionGranted) {
      const gpsRes = await tryGps();
      if (gpsRes) return gpsRes;
    }

    // Fast IP detection
    const ipRes = await tryIp();
    if (ipRes) return ipRes;

    const gpsRes = await tryGps();
    if (gpsRes) return gpsRes;
  }

  // Final fallback to live venue city from backend
  const fallbackCity = liveCities[0] || 'Betul';
  return {
    city: fallbackCity,
    state: 'Madhya Pradesh',
    source: 'live_venues',
  };
}
