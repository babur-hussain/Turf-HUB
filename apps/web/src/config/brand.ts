export interface BrandConfig {
  name: string;
  legalName: string;
  tagline: string;
  taglineHi: string;
  logo: {
    light: string;
    dark: string;
    icon: string;
  };
  colors: {
    primary: string;
    primaryDark: string;
    accent: string;
    accentDark: string;
  };
  support: {
    email: string;
    phone: string;
    displayPhone: string;
    whatsapp: string;
    hours: string;
  };
  social: {
    twitter: string;
    instagram: string;
    linkedin: string;
  };
}

export const brandConfig: BrandConfig = {
  name: 'TurfHub',
  legalName: 'TurfHub Sports Technologies Pvt. Ltd.',
  tagline: 'Instant sports turf and box cricket bookings across India',
  taglineHi: 'भारत भर में स्पोर्ट्स टर्फ और बॉक्स क्रिकेट की आसान ऑनलाइन बुकिंग',
  logo: {
    light: '/brand/logo.svg',
    dark: '/brand/logo-dark.svg',
    icon: '/brand/icon.svg',
  },
  colors: {
    primary: '#15803d',     // Forest Green (WCAG AA Compliant)
    primaryDark: '#22c55e', // Emerald Green for dark backgrounds
    accent: '#d97706',      // Warm Amber
    accentDark: '#f59e0b',
  },
  support: {
    email: 'support@turfhub.in',
    phone: '+919876543210',
    displayPhone: '+91 98765 43210',
    whatsapp: '+919876543210',
    hours: '6:00 AM - 11:00 PM IST',
  },
  social: {
    twitter: 'https://twitter.com/turfhub_in',
    instagram: 'https://instagram.com/turfhub.in',
    linkedin: 'https://linkedin.com/company/turfhub',
  },
};
