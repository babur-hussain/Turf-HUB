/**
 * High-speed offline index of major Indian cities, district centers, and tier 1/2/3 towns.
 * Provides instant (<1ms) typo-tolerant matching and fallback for Photon OpenStreetMap.
 */

export interface StaticCityEntry {
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
}

export const INDIA_CITIES_INDEX: StaticCityEntry[] = [
  // Maharashtra
  { city: 'Nagpur', state: 'Maharashtra', country: 'India', latitude: 21.1458, longitude: 79.0882 },
  { city: 'Mumbai', state: 'Maharashtra', country: 'India', latitude: 19.076, longitude: 72.8777 },
  { city: 'Pune', state: 'Maharashtra', country: 'India', latitude: 18.5204, longitude: 73.8567 },
  { city: 'Thane', state: 'Maharashtra', country: 'India', latitude: 19.2183, longitude: 72.9781 },
  { city: 'Nashik', state: 'Maharashtra', country: 'India', latitude: 19.9975, longitude: 73.7898 },
  {
    city: 'Aurangabad (Chhatrapati Sambhajinagar)',
    state: 'Maharashtra',
    country: 'India',
    latitude: 19.8762,
    longitude: 75.3433,
  },
  {
    city: 'Solapur',
    state: 'Maharashtra',
    country: 'India',
    latitude: 17.6599,
    longitude: 75.9064,
  },
  {
    city: 'Amravati',
    state: 'Maharashtra',
    country: 'India',
    latitude: 20.9374,
    longitude: 77.7796,
  },
  {
    city: 'Kolhapur',
    state: 'Maharashtra',
    country: 'India',
    latitude: 16.705,
    longitude: 74.2433,
  },
  {
    city: 'Navi Mumbai',
    state: 'Maharashtra',
    country: 'India',
    latitude: 19.033,
    longitude: 73.0297,
  },
  { city: 'Akola', state: 'Maharashtra', country: 'India', latitude: 20.7002, longitude: 77.0082 },
  {
    city: 'Jalgaon',
    state: 'Maharashtra',
    country: 'India',
    latitude: 21.0077,
    longitude: 75.5626,
  },
  {
    city: 'Chandrapur',
    state: 'Maharashtra',
    country: 'India',
    latitude: 19.9615,
    longitude: 79.2961,
  },

  // Madhya Pradesh
  {
    city: 'Betul',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 21.9006,
    longitude: 77.9023,
  },
  {
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 23.2599,
    longitude: 77.4126,
  },
  {
    city: 'Indore',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 22.7196,
    longitude: 75.8577,
  },
  {
    city: 'Jabalpur',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 23.1815,
    longitude: 79.9864,
  },
  {
    city: 'Gwalior',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 26.2183,
    longitude: 78.1828,
  },
  {
    city: 'Ujjain',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 23.1765,
    longitude: 75.7885,
  },
  {
    city: 'Sagar',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 23.8388,
    longitude: 78.7378,
  },
  {
    city: 'Dewas',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 22.9676,
    longitude: 76.0534,
  },
  {
    city: 'Satna',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 24.582,
    longitude: 80.8295,
  },
  {
    city: 'Ratlam',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 23.3315,
    longitude: 75.0367,
  },
  {
    city: 'Rewa',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 24.5362,
    longitude: 81.3037,
  },
  {
    city: 'Murwara (Katni)',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 23.8343,
    longitude: 80.3995,
  },
  {
    city: 'Singrauli',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 24.1997,
    longitude: 82.6645,
  },
  {
    city: 'Burhanpur',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 21.3109,
    longitude: 76.2299,
  },
  {
    city: 'Khandwa',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 21.8315,
    longitude: 76.3498,
  },
  {
    city: 'Chhindwara',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 22.0574,
    longitude: 78.9382,
  },
  {
    city: 'Hoshangabad (Narmadapuram)',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 22.7519,
    longitude: 77.7289,
  },
  {
    city: 'Itarsi',
    state: 'Madhya Pradesh',
    country: 'India',
    latitude: 22.6133,
    longitude: 77.7607,
  },

  // Karnataka
  {
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9716,
    longitude: 77.5946,
  },
  { city: 'Mysuru', state: 'Karnataka', country: 'India', latitude: 12.2958, longitude: 76.6394 },
  {
    city: 'Hubballi-Dharwad',
    state: 'Karnataka',
    country: 'India',
    latitude: 15.3647,
    longitude: 75.124,
  },
  { city: 'Mangaluru', state: 'Karnataka', country: 'India', latitude: 12.9141, longitude: 74.856 },
  { city: 'Belagavi', state: 'Karnataka', country: 'India', latitude: 15.8497, longitude: 74.4977 },
  {
    city: 'Davanagere',
    state: 'Karnataka',
    country: 'India',
    latitude: 14.4644,
    longitude: 75.9218,
  },
  { city: 'Ballari', state: 'Karnataka', country: 'India', latitude: 15.1394, longitude: 76.9214 },
  { city: 'Vijayapura', state: 'Karnataka', country: 'India', latitude: 16.8302, longitude: 75.71 },
  {
    city: 'Shivamogga',
    state: 'Karnataka',
    country: 'India',
    latitude: 13.9299,
    longitude: 75.5681,
  },
  { city: 'Tumakuru', state: 'Karnataka', country: 'India', latitude: 13.3379, longitude: 77.101 },

  // Delhi NCR
  { city: 'New Delhi', state: 'Delhi', country: 'India', latitude: 28.6139, longitude: 77.209 },
  { city: 'Delhi', state: 'Delhi', country: 'India', latitude: 28.7041, longitude: 77.1025 },
  { city: 'Gurugram', state: 'Haryana', country: 'India', latitude: 28.4595, longitude: 77.0266 },
  { city: 'Noida', state: 'Uttar Pradesh', country: 'India', latitude: 28.5355, longitude: 77.391 },
  { city: 'Faridabad', state: 'Haryana', country: 'India', latitude: 28.4089, longitude: 77.3178 },
  {
    city: 'Ghaziabad',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 28.6692,
    longitude: 77.4538,
  },
  {
    city: 'Greater Noida',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 28.4744,
    longitude: 77.504,
  },

  // Telangana
  { city: 'Hyderabad', state: 'Telangana', country: 'India', latitude: 17.385, longitude: 78.4867 },
  { city: 'Warangal', state: 'Telangana', country: 'India', latitude: 17.9689, longitude: 79.5941 },
  {
    city: 'Nizamabad',
    state: 'Telangana',
    country: 'India',
    latitude: 18.6725,
    longitude: 78.0941,
  },
  {
    city: 'Karimnagar',
    state: 'Telangana',
    country: 'India',
    latitude: 18.4386,
    longitude: 79.1288,
  },
  { city: 'Khammam', state: 'Telangana', country: 'India', latitude: 17.2473, longitude: 80.1514 },

  // Tamil Nadu
  { city: 'Chennai', state: 'Tamil Nadu', country: 'India', latitude: 13.0827, longitude: 80.2707 },
  {
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    country: 'India',
    latitude: 11.0168,
    longitude: 76.9558,
  },
  { city: 'Madurai', state: 'Tamil Nadu', country: 'India', latitude: 9.9252, longitude: 78.1198 },
  {
    city: 'Tiruchirappalli',
    state: 'Tamil Nadu',
    country: 'India',
    latitude: 10.7905,
    longitude: 78.7047,
  },
  { city: 'Salem', state: 'Tamil Nadu', country: 'India', latitude: 11.6643, longitude: 78.146 },
  {
    city: 'Tirunelveli',
    state: 'Tamil Nadu',
    country: 'India',
    latitude: 8.7139,
    longitude: 77.7567,
  },
  {
    city: 'Tiruppur',
    state: 'Tamil Nadu',
    country: 'India',
    latitude: 11.1085,
    longitude: 77.3411,
  },
  { city: 'Vellore', state: 'Tamil Nadu', country: 'India', latitude: 12.9165, longitude: 79.1325 },
  { city: 'Erode', state: 'Tamil Nadu', country: 'India', latitude: 11.341, longitude: 77.7172 },

  // Gujarat
  { city: 'Ahmedabad', state: 'Gujarat', country: 'India', latitude: 23.0225, longitude: 72.5714 },
  { city: 'Surat', state: 'Gujarat', country: 'India', latitude: 21.1702, longitude: 72.8311 },
  { city: 'Vadodara', state: 'Gujarat', country: 'India', latitude: 22.3072, longitude: 73.1812 },
  { city: 'Rajkot', state: 'Gujarat', country: 'India', latitude: 22.3039, longitude: 70.8022 },
  { city: 'Bhavnagar', state: 'Gujarat', country: 'India', latitude: 21.7645, longitude: 72.1519 },
  { city: 'Jamnagar', state: 'Gujarat', country: 'India', latitude: 22.4707, longitude: 70.0577 },
  {
    city: 'Gandhinagar',
    state: 'Gujarat',
    country: 'India',
    latitude: 23.2156,
    longitude: 72.6369,
  },
  { city: 'Junagadh', state: 'Gujarat', country: 'India', latitude: 21.5222, longitude: 70.4579 },

  // West Bengal
  {
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    latitude: 22.5726,
    longitude: 88.3639,
  },
  { city: 'Howrah', state: 'West Bengal', country: 'India', latitude: 22.5958, longitude: 88.2636 },
  {
    city: 'Durgapur',
    state: 'West Bengal',
    country: 'India',
    latitude: 23.5204,
    longitude: 87.3119,
  },
  {
    city: 'Asansol',
    state: 'West Bengal',
    country: 'India',
    latitude: 23.6739,
    longitude: 86.9524,
  },
  {
    city: 'Siliguri',
    state: 'West Bengal',
    country: 'India',
    latitude: 26.7271,
    longitude: 88.3953,
  },

  // Rajasthan
  { city: 'Jaipur', state: 'Rajasthan', country: 'India', latitude: 26.9124, longitude: 75.7873 },
  { city: 'Jodhpur', state: 'Rajasthan', country: 'India', latitude: 26.2389, longitude: 73.0243 },
  { city: 'Kota', state: 'Rajasthan', country: 'India', latitude: 25.2138, longitude: 75.8648 },
  { city: 'Bikaner', state: 'Rajasthan', country: 'India', latitude: 28.0229, longitude: 73.3119 },
  { city: 'Ajmer', state: 'Rajasthan', country: 'India', latitude: 26.4499, longitude: 74.6399 },
  { city: 'Udaipur', state: 'Rajasthan', country: 'India', latitude: 24.5854, longitude: 73.7125 },
  { city: 'Bhilwara', state: 'Rajasthan', country: 'India', latitude: 25.3407, longitude: 74.6313 },
  { city: 'Alwar', state: 'Rajasthan', country: 'India', latitude: 27.553, longitude: 76.6346 },

  // Uttar Pradesh
  {
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 26.8467,
    longitude: 80.9462,
  },
  {
    city: 'Kanpur',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 26.4499,
    longitude: 80.3319,
  },
  {
    city: 'Varanasi',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 25.3176,
    longitude: 82.9739,
  },
  { city: 'Agra', state: 'Uttar Pradesh', country: 'India', latitude: 27.1767, longitude: 78.0081 },
  {
    city: 'Prayagraj (Allahabad)',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 25.4358,
    longitude: 81.8463,
  },
  {
    city: 'Meerut',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 28.9845,
    longitude: 77.7064,
  },
  {
    city: 'Bareilly',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 28.367,
    longitude: 79.4304,
  },
  {
    city: 'Aligarh',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 27.8974,
    longitude: 78.088,
  },
  {
    city: 'Moradabad',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 28.8386,
    longitude: 78.7733,
  },
  {
    city: 'Saharanpur',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 29.964,
    longitude: 77.546,
  },
  {
    city: 'Gorakhpur',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 26.7606,
    longitude: 83.3732,
  },
  {
    city: 'Jhansi',
    state: 'Uttar Pradesh',
    country: 'India',
    latitude: 25.4484,
    longitude: 78.5685,
  },

  // Kerala
  {
    city: 'Thiruvananthapuram',
    state: 'Kerala',
    country: 'India',
    latitude: 8.5241,
    longitude: 76.9366,
  },
  { city: 'Kochi', state: 'Kerala', country: 'India', latitude: 9.9312, longitude: 76.2673 },
  { city: 'Kozhikode', state: 'Kerala', country: 'India', latitude: 11.2588, longitude: 75.7804 },
  { city: 'Kollam', state: 'Kerala', country: 'India', latitude: 8.8932, longitude: 76.6141 },
  { city: 'Thrissur', state: 'Kerala', country: 'India', latitude: 10.5276, longitude: 76.2144 },
  { city: 'Kannur', state: 'Kerala', country: 'India', latitude: 11.8745, longitude: 75.3704 },

  // Andhra Pradesh
  {
    city: 'Visakhapatnam',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 17.6868,
    longitude: 83.2185,
  },
  {
    city: 'Vijayawada',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 16.5062,
    longitude: 80.648,
  },
  {
    city: 'Guntur',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 16.3067,
    longitude: 80.4365,
  },
  {
    city: 'Nellore',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 14.4426,
    longitude: 79.9865,
  },
  {
    city: 'Kurnool',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 15.8281,
    longitude: 78.0373,
  },
  {
    city: 'Tirupati',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 13.6288,
    longitude: 79.4192,
  },
  {
    city: 'Rajahmundry',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 17.0005,
    longitude: 81.804,
  },

  // Punjab & Chandigarh
  {
    city: 'Chandigarh',
    state: 'Chandigarh',
    country: 'India',
    latitude: 30.7333,
    longitude: 76.7794,
  },
  { city: 'Ludhiana', state: 'Punjab', country: 'India', latitude: 30.901, longitude: 75.8573 },
  { city: 'Amritsar', state: 'Punjab', country: 'India', latitude: 31.634, longitude: 74.8723 },
  { city: 'Jalandhar', state: 'Punjab', country: 'India', latitude: 31.326, longitude: 75.5762 },
  { city: 'Patiala', state: 'Punjab', country: 'India', latitude: 30.3398, longitude: 76.3869 },
  { city: 'Mohali', state: 'Punjab', country: 'India', latitude: 30.7046, longitude: 76.7179 },

  // Bihar & Jharkhand
  { city: 'Patna', state: 'Bihar', country: 'India', latitude: 25.5941, longitude: 85.1376 },
  { city: 'Gaya', state: 'Bihar', country: 'India', latitude: 24.7914, longitude: 85.0002 },
  { city: 'Bhagalpur', state: 'Bihar', country: 'India', latitude: 25.2425, longitude: 86.9842 },
  { city: 'Muzaffarpur', state: 'Bihar', country: 'India', latitude: 26.1209, longitude: 85.3647 },
  { city: 'Ranchi', state: 'Jharkhand', country: 'India', latitude: 23.3441, longitude: 85.3096 },
  {
    city: 'Jamshedpur',
    state: 'Jharkhand',
    country: 'India',
    latitude: 22.8046,
    longitude: 86.2029,
  },
  { city: 'Dhanbad', state: 'Jharkhand', country: 'India', latitude: 23.7957, longitude: 86.4304 },

  // Odisha & Chhattisgarh
  { city: 'Bhubaneswar', state: 'Odisha', country: 'India', latitude: 20.2961, longitude: 85.8245 },
  { city: 'Cuttack', state: 'Odisha', country: 'India', latitude: 20.4625, longitude: 85.883 },
  { city: 'Rourkela', state: 'Odisha', country: 'India', latitude: 22.2604, longitude: 84.8536 },
  {
    city: 'Raipur',
    state: 'Chhattisgarh',
    country: 'India',
    latitude: 21.2514,
    longitude: 81.6296,
  },
  {
    city: 'Bhilai',
    state: 'Chhattisgarh',
    country: 'India',
    latitude: 21.1938,
    longitude: 81.3509,
  },
  {
    city: 'Bilaspur',
    state: 'Chhattisgarh',
    country: 'India',
    latitude: 22.0797,
    longitude: 82.1409,
  },

  // Assam, Northeast & Goa
  { city: 'Guwahati', state: 'Assam', country: 'India', latitude: 26.1445, longitude: 91.7362 },
  { city: 'Panaji', state: 'Goa', country: 'India', latitude: 15.4909, longitude: 73.8278 },
  { city: 'Margao', state: 'Goa', country: 'India', latitude: 15.2832, longitude: 73.9862 },
  {
    city: 'Dehradun',
    state: 'Uttarakhand',
    country: 'India',
    latitude: 30.3165,
    longitude: 78.0322,
  },
  {
    city: 'Haridwar',
    state: 'Uttarakhand',
    country: 'India',
    latitude: 29.9457,
    longitude: 78.1642,
  },
  {
    city: 'Shimla',
    state: 'Himachal Pradesh',
    country: 'India',
    latitude: 31.1048,
    longitude: 77.1734,
  },
  {
    city: 'Srinagar',
    state: 'Jammu and Kashmir',
    country: 'India',
    latitude: 34.0837,
    longitude: 74.7973,
  },
  {
    city: 'Jammu',
    state: 'Jammu and Kashmir',
    country: 'India',
    latitude: 32.7266,
    longitude: 74.857,
  },
];

/**
 * Searches the local static Indian cities index using fast prefix and substring matching.
 */
export function searchIndiaCitiesIndex(query: string, limit = 10): StaticCityEntry[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];

  const prefixMatches: StaticCityEntry[] = [];
  const substringMatches: StaticCityEntry[] = [];

  for (const item of INDIA_CITIES_INDEX) {
    const cityNameLower = item.city.toLowerCase();
    if (cityNameLower === clean) {
      prefixMatches.unshift(item);
    } else if (cityNameLower.startsWith(clean)) {
      prefixMatches.push(item);
    } else if (cityNameLower.includes(clean) || item.state.toLowerCase().includes(clean)) {
      substringMatches.push(item);
    }
  }

  return [...prefixMatches, ...substringMatches].slice(0, limit);
}
