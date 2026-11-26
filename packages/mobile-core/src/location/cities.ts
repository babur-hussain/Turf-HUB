export interface CityCoordinate {
  city: string;
  lat: number;
  lng: number;
  state: string;
}

export const MAJOR_INDIAN_CITIES: CityCoordinate[] = [
  // Madhya Pradesh
  { city: 'Betul', lat: 21.9059, lng: 77.8922, state: 'Madhya Pradesh' },
  { city: 'Bhopal', lat: 23.2599, lng: 77.4126, state: 'Madhya Pradesh' },
  { city: 'Indore', lat: 22.7196, lng: 75.8577, state: 'Madhya Pradesh' },
  { city: 'Jabalpur', lat: 23.1815, lng: 79.9864, state: 'Madhya Pradesh' },
  { city: 'Gwalior', lat: 26.2183, lng: 78.1828, state: 'Madhya Pradesh' },
  { city: 'Ujjain', lat: 23.1765, lng: 75.7885, state: 'Madhya Pradesh' },

  // Metros & Major Hubs
  { city: 'Bengaluru', lat: 12.9716, lng: 77.5946, state: 'Karnataka' },
  { city: 'Mumbai', lat: 19.0760, lng: 72.8777, state: 'Maharashtra' },
  { city: 'Delhi NCR', lat: 28.6139, lng: 77.2090, state: 'Delhi' },
  { city: 'Hyderabad', lat: 17.3850, lng: 78.4867, state: 'Telangana' },
  { city: 'Chennai', lat: 13.0827, lng: 80.2707, state: 'Tamil Nadu' },
  { city: 'Pune', lat: 18.5204, lng: 73.8567, state: 'Maharashtra' },
  { city: 'Kolkata', lat: 22.5726, lng: 88.3639, state: 'West Bengal' },
  { city: 'Ahmedabad', lat: 23.0225, lng: 72.5714, state: 'Gujarat' },
  { city: 'Jaipur', lat: 26.9124, lng: 75.7873, state: 'Rajasthan' },
  { city: 'Kochi', lat: 9.9312, lng: 76.2673, state: 'Kerala' },
  { city: 'Chandigarh', lat: 30.7333, lng: 76.7794, state: 'Punjab' },
  { city: 'Lucknow', lat: 26.8467, lng: 80.9462, state: 'Uttar Pradesh' },
  { city: 'Goa', lat: 15.2993, lng: 74.1240, state: 'Goa' },

  // Tier 2 Hubs
  { city: 'Nagpur', lat: 21.1458, lng: 79.0882, state: 'Maharashtra' },
  { city: 'Surat', lat: 21.1702, lng: 72.8311, state: 'Gujarat' },
  { city: 'Vadodara', lat: 22.3072, lng: 73.1812, state: 'Gujarat' },
  { city: 'Patna', lat: 25.6127, lng: 85.1589, state: 'Bihar' },
  { city: 'Ranchi', lat: 23.3441, lng: 85.3096, state: 'Jharkhand' },
  { city: 'Raipur', lat: 21.2514, lng: 81.6296, state: 'Chhattisgarh' },
  { city: 'Bhubaneswar', lat: 20.2961, lng: 85.8245, state: 'Odisha' },
  { city: 'Kanpur', lat: 26.4499, lng: 80.3319, state: 'Uttar Pradesh' },
  { city: 'Varanasi', lat: 25.3176, lng: 82.9739, state: 'Uttar Pradesh' },
  { city: 'Agra', lat: 27.1767, lng: 78.0081, state: 'Uttar Pradesh' },
  { city: 'Dehradun', lat: 30.3165, lng: 78.0322, state: 'Uttarakhand' },
  { city: 'Amritsar', lat: 31.6340, lng: 74.8723, state: 'Punjab' },
  { city: 'Ludhiana', lat: 30.9010, lng: 75.8573, state: 'Punjab' },
  { city: 'Visakhapatnam', lat: 17.6868, lng: 83.2185, state: 'Andhra Pradesh' },
  { city: 'Vijayawada', lat: 16.5062, lng: 80.6480, state: 'Andhra Pradesh' },
  { city: 'Coimbatore', lat: 11.0168, lng: 76.9558, state: 'Tamil Nadu' },
  { city: 'Madurai', lat: 9.9252, lng: 78.1198, state: 'Tamil Nadu' },
  { city: 'Kozhikode', lat: 11.2588, lng: 75.7804, state: 'Kerala' },
  { city: 'Mangalore', lat: 12.9141, lng: 74.8560, state: 'Karnataka' },
  { city: 'Mysuru', lat: 12.2958, lng: 76.6394, state: 'Karnataka' },
  { city: 'Jodhpur', lat: 26.2389, lng: 73.0243, state: 'Rajasthan' },
  { city: 'Udaipur', lat: 24.5854, lng: 73.7125, state: 'Rajasthan' },
  { city: 'Guwahati', lat: 26.1445, lng: 91.7362, state: 'Assam' },
];

const CITY_ALIASES: Record<string, string> = {
  betul: 'Betul',
  bhopal: 'Bhopal',
  indore: 'Indore',
  jabalpur: 'Jabalpur',
  gwalior: 'Gwalior',
  ujjain: 'Ujjain',
  nagpur: 'Nagpur',
  surat: 'Surat',
  vadodara: 'Vadodara',
  baroda: 'Vadodara',
  bangalore: 'Bengaluru',
  bengaluru: 'Bengaluru',
  bombay: 'Mumbai',
  mumbai: 'Mumbai',
  delhi: 'Delhi NCR',
  'new delhi': 'Delhi NCR',
  noida: 'Delhi NCR',
  gurgaon: 'Delhi NCR',
  gurugram: 'Delhi NCR',
  ghaziabad: 'Delhi NCR',
  faridabad: 'Delhi NCR',
  hyderabad: 'Hyderabad',
  secunderabad: 'Hyderabad',
  madras: 'Chennai',
  chennai: 'Chennai',
  pune: 'Pune',
  kolkata: 'Kolkata',
  calcutta: 'Kolkata',
  ahmedabad: 'Ahmedabad',
  jaipur: 'Jaipur',
  cochin: 'Kochi',
  kochi: 'Kochi',
  chandigarh: 'Chandigarh',
  lucknow: 'Lucknow',
  goa: 'Goa',
  panaji: 'Goa',
  patna: 'Patna',
  ranchi: 'Ranchi',
  raipur: 'Raipur',
  bhubaneswar: 'Bhubaneswar',
  kanpur: 'Kanpur',
  varanasi: 'Varanasi',
  banaras: 'Varanasi',
  kashi: 'Varanasi',
  agra: 'Agra',
  dehradun: 'Dehradun',
  amritsar: 'Amritsar',
  ludhiana: 'Ludhiana',
  visakhapatnam: 'Visakhapatnam',
  vizag: 'Visakhapatnam',
  vijayawada: 'Vijayawada',
  coimbatore: 'Coimbatore',
  madurai: 'Madurai',
  kozhikode: 'Kozhikode',
  calicut: 'Kozhikode',
  mangalore: 'Mangalore',
  mangaluru: 'Mangalore',
  mysore: 'Mysuru',
  mysuru: 'Mysuru',
  jodhpur: 'Jodhpur',
  udaipur: 'Udaipur',
  guwahati: 'Guwahati',
};

export function normalizeCityName(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const clean = raw.trim().toLowerCase();
  if (CITY_ALIASES[clean]) {
    return CITY_ALIASES[clean]!;
  }
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (clean === alias || clean.startsWith(alias) || clean.endsWith(alias)) {
      return canonical;
    }
  }
  return null;
}

/**
 * Calculates distance between two coordinates in kilometers using the Haversine formula.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Finds the nearest major city to given latitude and longitude within radius (default 80km).
 */
export function findNearestMajorCity(
  lat: number,
  lng: number,
  maxDistanceKm = 80,
): CityCoordinate | null {
  let nearest: CityCoordinate | null = null;
  let minDistance = Infinity;

  for (const item of MAJOR_INDIAN_CITIES) {
    const dist = calculateDistanceKm(lat, lng, item.lat, item.lng);
    if (dist < minDistance && dist <= maxDistanceKm) {
      minDistance = dist;
      nearest = item;
    }
  }

  return nearest;
}
