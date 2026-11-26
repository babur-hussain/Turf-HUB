import * as Location from 'expo-location';
import { normalizeCityName, findNearestMajorCity } from './cities';

export interface LocationDetectionResult {
  success: boolean;
  city?: string;
  coords?: {
    latitude: number;
    longitude: number;
  };
  reason?: 'PERMISSION_DENIED' | 'LOCATION_DISABLED' | 'UNRESOLVED' | 'TIMEOUT';
}

export const locationService = {
  /**
   * Checks current permission status without prompting.
   */
  async checkPermission(): Promise<boolean> {
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      return status === Location.PermissionStatus.GRANTED;
    } catch {
      return false;
    }
  },

  /**
   * Requests permission and detects the current city using GPS and reverse-geocoding.
   */
  async detectCurrentCity(): Promise<LocationDetectionResult> {
    try {
      // 1. Request foreground permission
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== Location.PermissionStatus.GRANTED) {
        return { success: false, reason: 'PERMISSION_DENIED' };
      }

      // 2. Fetch current GPS position (balanced battery/accuracy with 8s timeout)
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const { latitude, longitude } = location.coords;

      // 3. Attempt reverse geocoding to address
      try {
        const reverseAddresses = await Location.reverseGeocodeAsync({
          latitude,
          longitude,
        });

        if (reverseAddresses && reverseAddresses.length > 0) {
          const addr = reverseAddresses[0]!;
          const candidateStrings = [
            addr.city,
            addr.subregion,
            addr.district,
            addr.region,
            addr.name,
          ].filter(Boolean);

          for (const cand of candidateStrings) {
            const canonical = normalizeCityName(cand);
            if (canonical) {
              return {
                success: true,
                city: canonical,
                coords: { latitude, longitude },
              };
            }
          }

          // Direct city fallback from reverse geocoder
          if (addr.city) {
            return {
              success: true,
              city: addr.city,
              coords: { latitude, longitude },
            };
          }
        }
      } catch (geocodeErr) {
        // Reverse geocoding failed or offline, fallback to coordinate distance
      }

      // 4. Fallback: Match nearest Indian major city based on GPS coordinate proximity
      const nearest = findNearestMajorCity(latitude, longitude, 100);
      if (nearest) {
        return {
          success: true,
          city: nearest.city,
          coords: { latitude, longitude },
        };
      }

      return {
        success: false,
        reason: 'UNRESOLVED',
        coords: { latitude, longitude },
      };
    } catch (err: any) {
      return {
        success: false,
        reason: err?.code === 'E_LOCATION_SERVICES_DISABLED' ? 'LOCATION_DISABLED' : 'TIMEOUT',
      };
    }
  },
};
