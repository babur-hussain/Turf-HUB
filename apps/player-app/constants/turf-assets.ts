export const SPORTS_LIST = [
  { key: 'ALL', labelKey: 'common.all', emoji: '🏆' },
  { key: 'CRICKET', labelKey: 'sports.CRICKET', emoji: '🏏' },
  { key: 'FOOTBALL', labelKey: 'sports.FOOTBALL', emoji: '⚽' },
  { key: 'BADMINTON', labelKey: 'sports.BADMINTON', emoji: '🏸' },
  { key: 'TENNIS', labelKey: 'sports.TENNIS', emoji: '🎾' },
  { key: 'PADEL', labelKey: 'sports.PADEL', emoji: '🎾' },
  { key: 'TABLE_TENNIS', labelKey: 'sports.TABLE_TENNIS', emoji: '🏓' },
  { key: 'PICKLEBALL', labelKey: 'sports.PICKLEBALL', emoji: '🥒' },
  { key: 'BASKETBALL', labelKey: 'sports.BASKETBALL', emoji: '🏀' },
  { key: 'VOLLEYBALL', labelKey: 'sports.VOLLEYBALL', emoji: '🏐' },
  { key: 'KABADDI', labelKey: 'sports.KABADDI', emoji: '🤼' },
  { key: 'HOCKEY', labelKey: 'sports.HOCKEY', emoji: '🏑' },
];

export const DEFAULT_TURF_IMAGES: Record<string, string> = {
  FOOTBALL:
    'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80',
  CRICKET:
    'https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=900&q=80',
  BADMINTON:
    'https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80',
  TENNIS:
    'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80',
  KABADDI:
    'https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80',
  HOCKEY:
    'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=900&q=80',
  DEFAULT:
    'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80',
};

export function getTurfImage(turf?: {
  coverUrl?: string;
  imageUrl?: string;
  images?: string[];
  photos?: string[];
  sports?: string[];
}): string {
  const candidates = [turf?.coverUrl, turf?.imageUrl, turf?.images?.[0], turf?.photos?.[0]];
  for (const url of candidates) {
    if (typeof url === 'string' && url.trim().length > 0) {
      return url.trim();
    }
  }
  const firstSport = (turf?.sports?.[0] || '').toUpperCase();
  return DEFAULT_TURF_IMAGES[firstSport] || DEFAULT_TURF_IMAGES.DEFAULT;
}

export function getSportEmoji(sport?: string): string {
  const s = (sport || '').toUpperCase();
  switch (s) {
    case 'FOOTBALL':
      return '⚽ Football';
    case 'CRICKET':
      return '🏏 Box Cricket';
    case 'BADMINTON':
      return '🏸 Badminton';
    case 'TENNIS':
      return '🎾 Tennis';
    case 'PADEL':
      return '🎾 Padel';
    case 'TABLE_TENNIS':
      return '🏓 Table Tennis';
    case 'PICKLEBALL':
      return '🥒 Pickleball';
    case 'BASKETBALL':
      return '🏀 Basketball';
    case 'VOLLEYBALL':
      return '🏐 Volleyball';
    case 'KABADDI':
      return '🤼 Kabaddi';
    case 'HOCKEY':
      return '🏑 Hockey';
    default:
      return '🏟️ Sports Turf';
  }
}
