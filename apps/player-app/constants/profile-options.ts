export interface AvatarPreset {
  token: string;
  emoji: string;
  labelEn: string;
  labelHi: string;
  bg: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { token: 'avatar:striker', emoji: '⚽', labelEn: 'Striker', labelHi: 'स्ट्राइकर', bg: '#11833b' },
  {
    token: 'avatar:batter',
    emoji: '🏏',
    labelEn: 'All-Rounder',
    labelHi: 'ऑलराउंडर',
    bg: '#0f766e',
  },
  { token: 'avatar:shuttler', emoji: '🏸', labelEn: 'Shuttler', labelHi: 'शटलर', bg: '#2563eb' },
  { token: 'avatar:ace', emoji: '🎾', labelEn: 'Court Ace', labelHi: 'कोर्ट ऐस', bg: '#ca8a04' },
  { token: 'avatar:hooper', emoji: '🏀', labelEn: 'Hooper', labelHi: 'बास्केटबॉल', bg: '#ea580c' },
  { token: 'avatar:captain', emoji: '🧢', labelEn: 'Captain', labelHi: 'कप्तान', bg: '#7c3aed' },
  { token: 'avatar:mvp', emoji: '🏆', labelEn: 'MVP', labelHi: 'एमवीपी', bg: '#b45309' },
  { token: 'avatar:spark', emoji: '⚡', labelEn: 'Speedster', labelHi: 'स्पीडस्टर', bg: '#dc2626' },
];

export function resolveAvatarPreset(avatarUrl?: string | null): AvatarPreset | null {
  if (!avatarUrl || !avatarUrl.startsWith('avatar:')) return null;
  return AVATAR_PRESETS.find(item => item.token === avatarUrl) ?? null;
}

export const GENDER_OPTIONS = [
  { value: 'MALE', labelEn: 'Male', labelHi: 'पुरुष' },
  { value: 'FEMALE', labelEn: 'Female', labelHi: 'महिला' },
  { value: 'NON_BINARY', labelEn: 'Non-binary', labelHi: 'नॉन-बाइनरी' },
  { value: 'PREFER_NOT_TO_SAY', labelEn: 'Prefer not to say', labelHi: 'नहीं बताना है' },
] as const;

export const SKILL_LEVEL_OPTIONS = [
  { value: 'BEGINNER', labelEn: 'Beginner', labelHi: 'शुरुआती' },
  { value: 'INTERMEDIATE', labelEn: 'Intermediate', labelHi: 'मध्यम' },
  { value: 'COMPETITIVE', labelEn: 'Competitive', labelHi: 'प्रतिस्पर्धी' },
  { value: 'PRO', labelEn: 'Pro', labelHi: 'प्रो' },
] as const;

export const TIME_SLOT_OPTIONS = [
  { value: 'MORNING', labelEn: 'Morning (5–11 AM)', labelHi: 'सुबह (5–11)' },
  { value: 'AFTERNOON', labelEn: 'Afternoon (11 AM–4 PM)', labelHi: 'दोपहर (11–4)' },
  { value: 'EVENING', labelEn: 'Evening (4–8 PM)', labelHi: 'शाम (4–8)' },
  { value: 'NIGHT', labelEn: 'Night (8 PM–1 AM)', labelHi: 'रात (8–1)' },
  { value: 'ANY', labelEn: 'Anytime', labelHi: 'कभी भी' },
] as const;

export type GenderValue = (typeof GENDER_OPTIONS)[number]['value'];
export type SkillLevelValue = (typeof SKILL_LEVEL_OPTIONS)[number]['value'];
export type TimeSlotValue = (typeof TIME_SLOT_OPTIONS)[number]['value'];
