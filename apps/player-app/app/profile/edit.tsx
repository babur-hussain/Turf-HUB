import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  Header,
  Input,
  Screen,
  Text,
  haptic,
  mobileApi,
  useAuth,
  useCity,
  useQuery,
  useQueryClient,
  useResponsiveLayout,
  useTheme,
  useTranslation,
} from '@turfhub/mobile-core';
import {
  Calendar,
  Check,
  Globe,
  Hash,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  User as UserIcon,
} from 'lucide-react-native';
import { SPORTS_LIST } from '../../constants/turf-assets';
import {
  AVATAR_PRESETS,
  GENDER_OPTIONS,
  GenderValue,
  SKILL_LEVEL_OPTIONS,
  SkillLevelValue,
  TIME_SLOT_OPTIONS,
  TimeSlotValue,
} from '../../constants/profile-options';
import { PlayerAvatar } from '../../components/profile/PlayerAvatar';

interface UserProfilePayload {
  id: string;
  name?: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  bio?: string;
  preferredSports?: string[];
  preferredCity?: string;
  area?: string;
  dateOfBirth?: string;
  gender?: GenderValue;
  skillLevel?: SkillLevelValue;
  playingPosition?: string;
  jerseyNumber?: number | null;
  preferredTimeSlot?: TimeSlotValue;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  locale?: 'en' | 'hi';
  whatsappConsent?: { granted?: boolean };
}

interface FormErrors {
  name?: string;
  avatarUrl?: string;
  phone?: string;
  email?: string;
  dateOfBirth?: string;
  jerseyNumber?: string;
  emergencyContactPhone?: string;
}

function normalizePhoneInput(raw: string): string {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  if (!cleaned) return '';
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) return cleaned;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

export default function EditProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { locale, setLocale } = useTranslation();
  const { user, isAuthenticated, refreshSession } = useAuth();
  const { availableCities, selectedCity, setCity } = useCity();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const isHi = locale === 'hi';

  const {
    data: profile,
    isLoading: profileLoading,
    refetch,
  } = useQuery({
    queryKey: ['user-profile', user?.uid],
    queryFn: async () => mobileApi.get<UserProfilePayload>('/me'),
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
  });

  const hydratedUidRef = useRef<string | null>(null);

  const [name, setName] = useState(user?.name || '');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [customAvatarUrl, setCustomAvatarUrl] = useState('');
  const [bio, setBio] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<GenderValue | ''>('');

  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [whatsappGranted, setWhatsappGranted] = useState(false);

  const [preferredSports, setPreferredSports] = useState<string[]>([]);
  const [skillLevel, setSkillLevel] = useState<SkillLevelValue | ''>('');
  const [playingPosition, setPlayingPosition] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [preferredTimeSlot, setPreferredTimeSlot] = useState<TimeSlotValue | ''>('');

  const [preferredCity, setPreferredCity] = useState(selectedCity || '');
  const [area, setArea] = useState('');

  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [preferredLocale, setPreferredLocale] = useState<'en' | 'hi'>(locale);

  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile || hydratedUidRef.current === profile.id) return;
    hydratedUidRef.current = profile.id;

    setName(profile.name || user?.name || '');
    const loadedAvatar = profile.avatarUrl || '';
    setAvatarUrl(loadedAvatar);
    setCustomAvatarUrl(/^https?:\/\//i.test(loadedAvatar) ? loadedAvatar : '');
    setBio(profile.bio || '');
    setDateOfBirth(profile.dateOfBirth || '');
    setGender(profile.gender || '');

    setPhoneInput(profile.phone || '');
    setEmailInput(profile.email || '');
    setWhatsappGranted(Boolean(profile.whatsappConsent?.granted));

    setPreferredSports(Array.isArray(profile.preferredSports) ? profile.preferredSports : []);
    setSkillLevel(profile.skillLevel || '');
    setPlayingPosition(profile.playingPosition || '');
    setJerseyNumber(
      profile.jerseyNumber !== undefined && profile.jerseyNumber !== null
        ? String(profile.jerseyNumber)
        : '',
    );
    setPreferredTimeSlot(profile.preferredTimeSlot || '');

    setPreferredCity(profile.preferredCity || selectedCity || '');
    setArea(profile.area || '');

    setEmergencyContactName(profile.emergencyContactName || '');
    setEmergencyContactPhone(profile.emergencyContactPhone || '');
    if (profile.locale === 'en' || profile.locale === 'hi') {
      setPreferredLocale(profile.locale);
    }
  }, [profile, selectedCity, user?.name]);

  const editableSports = useMemo(() => SPORTS_LIST.filter(item => item.key !== 'ALL'), []);

  const cityChoices = useMemo(() => {
    const base = [...availableCities];
    if (preferredCity && !base.includes(preferredCity)) {
      base.unshift(preferredCity);
    }
    return base.slice(0, 12);
  }, [availableCities, preferredCity]);

  const isPhoneLocked = Boolean(profile?.phone);
  const isEmailLocked = Boolean(profile?.email);

  const toggleSport = (sportKey: string) => {
    haptic.selection();
    setPreferredSports(prev =>
      prev.includes(sportKey) ? prev.filter(s => s !== sportKey) : [...prev, sportKey],
    );
  };

  const selectAvatarPreset = (token: string) => {
    haptic.selection();
    setAvatarUrl(token);
    setCustomAvatarUrl('');
    setErrors(prev => ({ ...prev, avatarUrl: undefined }));
  };

  const handleCustomAvatarChange = (text: string) => {
    setCustomAvatarUrl(text);
    const trimmed = text.trim();
    if (trimmed) {
      setAvatarUrl(trimmed);
    } else if (!avatarUrl.startsWith('avatar:')) {
      setAvatarUrl('');
    }
    if (errors.avatarUrl) {
      setErrors(prev => ({ ...prev, avatarUrl: undefined }));
    }
  };

  const validateForm = (): boolean => {
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = isHi ? 'कृपया अपना नाम दर्ज करें।' : 'Display name is required.';
    } else if (trimmedName.length > 60) {
      nextErrors.name = isHi
        ? 'नाम 60 अक्षरों से कम होना चाहिए।'
        : 'Display name must be 60 characters or fewer.';
    }

    const trimmedAvatar = avatarUrl.trim();
    if (
      trimmedAvatar &&
      !/^https?:\/\/.+/i.test(trimmedAvatar) &&
      !/^avatar:[a-z0-9-]+$/.test(trimmedAvatar)
    ) {
      nextErrors.avatarUrl = isHi
        ? 'कृपया सही http/https फ़ोटो URL चुनें या ऊपर से अवतार चुनें।'
        : 'Enter a valid http:// or https:// image URL, or pick an avatar above.';
    }

    if (!isPhoneLocked && phoneInput.trim()) {
      const normalized = normalizePhoneInput(phoneInput);
      if (!/^\+91[6-9]\d{9}$/.test(normalized)) {
        nextErrors.phone = isHi
          ? 'कृपया सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
          : 'Enter a valid 10-digit Indian mobile number (e.g. 9876543210).';
      }
    }

    if (!isEmailLocked && emailInput.trim()) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim())) {
        nextErrors.email = isHi ? 'कृपया सही ईमेल पता दर्ज करें।' : 'Enter a valid email address.';
      }
    }

    const trimmedDob = dateOfBirth.trim();
    if (trimmedDob) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDob)) {
        nextErrors.dateOfBirth = isHi
          ? 'YYYY-MM-DD प्रारूप उपयोग करें (जैसे 1998-06-15)।'
          : 'Use YYYY-MM-DD format (e.g. 1998-06-15).';
      } else {
        const [y, m, d] = trimmedDob.split('-').map(Number);
        const parsed = new Date(Date.UTC(y!, m! - 1, d!));
        const validCalendar =
          parsed.getUTCFullYear() === y &&
          parsed.getUTCMonth() === m! - 1 &&
          parsed.getUTCDate() === d;
        if (!validCalendar || parsed.getTime() > Date.now()) {
          nextErrors.dateOfBirth = isHi
            ? 'कृपया अतीत की सही जन्मतिथि दर्ज करें।'
            : 'Please enter a valid date in the past.';
        }
      }
    }

    const trimmedJersey = jerseyNumber.trim();
    if (trimmedJersey) {
      const num = Number(trimmedJersey);
      if (!Number.isInteger(num) || num < 0 || num > 99) {
        nextErrors.jerseyNumber = isHi
          ? 'जर्सी नंबर 0 से 99 के बीच होना चाहिए।'
          : 'Jersey number must be a whole number from 0 to 99.';
      }
    }

    const trimmedEmergencyPhone = emergencyContactPhone.trim().replace(/[\s-]/g, '');
    if (trimmedEmergencyPhone && !/^\+?[0-9]{10,15}$/.test(trimmedEmergencyPhone)) {
      nextErrors.emergencyContactPhone = isHi
        ? '10 से 15 अंकों का आपातकालीन फ़ोन नंबर दर्ज करें।'
        : 'Emergency phone must be 10 to 15 digits.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = async () => {
    if (saving) return;
    if (!validateForm()) {
      haptic.warning();
      return;
    }

    setSaving(true);
    try {
      const trimmedJersey = jerseyNumber.trim();
      const payload: Record<string, unknown> = {
        name: name.trim(),
        avatarUrl: avatarUrl.trim(),
        bio: bio.trim(),
        preferredSports,
        preferredCity: preferredCity.trim(),
        area: area.trim(),
        dateOfBirth: dateOfBirth.trim(),
        gender: gender || null,
        skillLevel: skillLevel || null,
        playingPosition: playingPosition.trim(),
        jerseyNumber: trimmedJersey ? Number(trimmedJersey) : null,
        preferredTimeSlot: preferredTimeSlot || null,
        emergencyContactName: emergencyContactName.trim(),
        emergencyContactPhone: emergencyContactPhone.trim().replace(/[\s-]/g, ''),
        locale: preferredLocale,
      };

      if (!isPhoneLocked && phoneInput.trim()) {
        payload.phone = normalizePhoneInput(phoneInput);
      }
      if (!isEmailLocked && emailInput.trim()) {
        payload.email = emailInput.trim().toLowerCase();
      }

      const updatedProfile = await mobileApi.patch<UserProfilePayload>('/me', payload);

      const currentWa = Boolean(profile?.whatsappConsent?.granted);
      if (whatsappGranted !== currentWa) {
        await mobileApi
          .patch('/me/whatsapp-consent', {
            granted: whatsappGranted,
            source: 'SETTINGS',
          })
          .catch(() => {});
      }

      if (preferredCity.trim()) {
        await setCity(preferredCity.trim());
      }
      if (preferredLocale !== locale) {
        setLocale(preferredLocale);
      }

      queryClient.setQueryData(['user-profile', user?.uid], {
        ...updatedProfile,
        whatsappConsent: { granted: whatsappGranted },
      });
      await queryClient.invalidateQueries({ queryKey: ['user-profile'] });
      void refreshSession().catch(() => {});

      haptic.success();
      Alert.alert(
        isHi ? 'प्रोफ़ाइल सहेजी गई' : 'Profile Updated',
        isHi
          ? 'आपकी सभी खिलाड़ी जानकारी सफलतापूर्वक सहेज ली गई है।'
          : 'All your player details and preferences have been saved.',
        [{ text: isHi ? 'ठीक है' : 'Done', onPress: () => router.back() }],
      );
    } catch (err: any) {
      haptic.error();
      Alert.alert(
        isHi ? 'अपडेट विफल' : 'Could Not Save Profile',
        err?.message || (isHi ? 'कृपया पुनः प्रयास करें।' : 'Please check your details and retry.'),
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isAuthenticated || !user) {
    return (
      <Screen edges={['top', 'left', 'right']}>
        <Header
          title={isHi ? 'प्रोफ़ाइल संपादित करें' : 'Edit Profile'}
          onBack={() => router.back()}
          maxWidth={readableMaxWidth}
        />
        <View style={styles.centerState}>
          <Text variant="title2" style={{ textAlign: 'center', fontWeight: '800' }}>
            {isHi ? 'साइन इन आवश्यक है' : 'Sign In Required'}
          </Text>
          <Text
            variant="body"
            color={colors.mutedForeground}
            style={{ textAlign: 'center', marginTop: 8, marginBottom: 20, maxWidth: 320 }}
          >
            {isHi
              ? 'अपनी खिलाड़ी प्रोफ़ाइल और प्राथमिकताएं संपादित करने के लिए साइन इन करें।'
              : 'Sign in to customize your player profile, sports, home city, and emergency info.'}
          </Text>
          <Button
            title={isHi ? 'साइन इन करें' : 'Sign In / Register'}
            onPress={() => router.push('/(auth)/login')}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title={isHi ? 'प्रोफ़ाइल संपादित करें' : 'Edit Profile'}
        subtitle={isHi ? 'खिलाड़ी विवरण, खेल और प्राथमिकताएं' : 'Player identity, sports & preferences'}
        onBack={() => router.back()}
        maxWidth={readableMaxWidth}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {profileLoading && !profile ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 12 }}>
              {isHi ? 'प्रोफ़ाइल लोड हो रही है...' : 'Loading your profile...'}
            </Text>
            <TouchableOpacity onPress={() => void refetch()} style={{ marginTop: 12 }}>
              <Text variant="bodyBold" color={colors.primary}>
                {isHi ? 'पुनः प्रयास करें' : 'Retry'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                styles.scrollContent,
                {
                  paddingHorizontal: horizontalPadding,
                  maxWidth: readableMaxWidth,
                  width: '100%',
                  alignSelf: 'center',
                },
              ]}
            >
              {/* 1. Avatar Studio */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.avatarPreviewRow}>
                  <PlayerAvatar
                    name={name}
                    phone={phoneInput || user.phone}
                    avatarUrl={avatarUrl}
                    size={72}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="title3" style={{ fontWeight: '800' }}>
                      {name.trim() || (isHi ? 'खिलाड़ी' : 'Player')}
                    </Text>
                    <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                      {isHi
                        ? 'नीचे से स्पोर्ट्स अवतार चुनें या कस्टम फ़ोटो URL जोड़ें'
                        : 'Choose an athletic avatar preset below or paste a custom image URL'}
                    </Text>
                    {avatarUrl ? (
                      <TouchableOpacity
                        onPress={() => {
                          haptic.selection();
                          setAvatarUrl('');
                          setCustomAvatarUrl('');
                        }}
                        style={styles.clearAvatarBtn}
                      >
                        <Text
                          variant="caption"
                          color={colors.primary}
                          style={{ fontWeight: '700' }}
                        >
                          {isHi ? 'अवतार हटाएं (अक्षर दिखाएं)' : 'Reset to initials'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.presetRow}
                >
                  {AVATAR_PRESETS.map(preset => {
                    const selected = avatarUrl === preset.token;
                    return (
                      <TouchableOpacity
                        key={preset.token}
                        onPress={() => selectAvatarPreset(preset.token)}
                        activeOpacity={0.8}
                        style={[
                          styles.presetPill,
                          {
                            backgroundColor: selected ? `${preset.bg}20` : colors.muted,
                            borderColor: selected ? preset.bg : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 18 }}>{preset.emoji}</Text>
                        <Text
                          variant="caption"
                          style={{
                            fontWeight: '700',
                            color: selected ? preset.bg : colors.foreground,
                          }}
                        >
                          {isHi ? preset.labelHi : preset.labelEn}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <Input
                  label={isHi ? 'कस्टम फ़ोटो URL (वैकल्पिक)' : 'Custom Photo URL (Optional)'}
                  placeholder="https://example.com/my-photo.jpg"
                  value={customAvatarUrl}
                  onChangeText={handleCustomAvatarChange}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  error={errors.avatarUrl}
                  containerStyle={{ marginTop: 12, marginBottom: 0 }}
                />
              </View>

              {/* 2. Basic Personal Info */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <SectionHeading
                  icon={<UserIcon size={17} color={colors.primary} />}
                  title={isHi ? 'व्यक्तिगत जानकारी' : 'Personal Details'}
                />

                <Input
                  label={isHi ? 'पूरा नाम *' : 'Full Name *'}
                  placeholder={isHi ? 'अपना नाम दर्ज करें' : 'Enter your display name'}
                  value={name}
                  onChangeText={v => {
                    setName(v);
                    if (errors.name) setErrors(prev => ({ ...prev, name: undefined }));
                  }}
                  maxLength={60}
                  error={errors.name}
                />

                <Input
                  label={
                    isHi
                      ? `खिलाड़ी बायो (${bio.length}/200)`
                      : `Player Bio / Tagline (${bio.length}/200)`
                  }
                  placeholder={
                    isHi
                      ? 'जैसे: सप्ताहांत 7v7 मिडफ़ील्डर और बॉक्स क्रिकेट ऑलराउंडर'
                      : 'e.g. Weekend 7v7 midfielder & box-cricket all-rounder'
                  }
                  value={bio}
                  onChangeText={setBio}
                  maxLength={200}
                  multiline
                  numberOfLines={3}
                  style={{ minHeight: 74, paddingTop: 10, textAlignVertical: 'top' }}
                />

                <Input
                  label={isHi ? 'जन्मतिथि (YYYY-MM-DD)' : 'Date of Birth (YYYY-MM-DD)'}
                  placeholder="1998-06-15"
                  value={dateOfBirth}
                  onChangeText={v => {
                    setDateOfBirth(v);
                    if (errors.dateOfBirth) {
                      setErrors(prev => ({ ...prev, dateOfBirth: undefined }));
                    }
                  }}
                  maxLength={10}
                  keyboardType="numbers-and-punctuation"
                  leftIcon={<Calendar size={16} color={colors.mutedForeground} />}
                  error={errors.dateOfBirth}
                />

                <Text
                  variant="subheadline"
                  color={colors.mutedForeground}
                  style={styles.fieldLabel}
                >
                  {isHi ? 'लिंग' : 'Gender'}
                </Text>
                <View style={styles.chipWrap}>
                  {GENDER_OPTIONS.map(opt => {
                    const active = gender === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        onPress={() => {
                          haptic.selection();
                          setGender(active ? '' : opt.value);
                        }}
                        activeOpacity={0.75}
                        style={[
                          styles.choiceChip,
                          {
                            backgroundColor: active ? `${colors.primary}18` : colors.muted,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          variant="caption"
                          style={{
                            fontWeight: active ? '800' : '600',
                            color: active ? colors.primary : colors.foreground,
                          }}
                        >
                          {isHi ? opt.labelHi : opt.labelEn}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* 3. Contact & Account Verification */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <SectionHeading
                  icon={<ShieldCheck size={17} color={colors.primary} />}
                  title={isHi ? 'संपर्क और सत्यापन' : 'Contact & Verification'}
                />

                {isPhoneLocked ? (
                  <View
                    style={[
                      styles.lockedFieldBox,
                      { backgroundColor: colors.muted, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.lockedFieldLeft}>
                      <Phone size={16} color={colors.primary} />
                      <View>
                        <Text variant="caption" color={colors.mutedForeground}>
                          {isHi ? 'सत्यापित मोबाइल नंबर' : 'Verified Mobile Number'}
                        </Text>
                        <Text variant="bodyBold">{phoneInput}</Text>
                      </View>
                    </View>
                    <View style={[styles.verifiedTag, { backgroundColor: `${colors.primary}18` }]}>
                      <ShieldCheck size={13} color={colors.primary} />
                      <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                        {isHi ? 'सत्यापित' : 'Verified'}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Input
                    label={isHi ? 'मोबाइल नंबर (+91)' : 'Mobile Number (+91)'}
                    placeholder="9876543210"
                    value={phoneInput}
                    onChangeText={v => {
                      setPhoneInput(v);
                      if (errors.phone) setErrors(prev => ({ ...prev, phone: undefined }));
                    }}
                    keyboardType="phone-pad"
                    maxLength={14}
                    leftIcon={<Phone size={16} color={colors.mutedForeground} />}
                    error={errors.phone}
                  />
                )}

                {isEmailLocked ? (
                  <View
                    style={[
                      styles.lockedFieldBox,
                      {
                        backgroundColor: colors.muted,
                        borderColor: colors.border,
                        marginTop: 12,
                      },
                    ]}
                  >
                    <View style={styles.lockedFieldLeft}>
                      <Mail size={16} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <Text variant="caption" color={colors.mutedForeground}>
                          {isHi ? 'लिंक किया गया ईमेल' : 'Linked Email Address'}
                        </Text>
                        <Text variant="bodyBold" numberOfLines={1}>
                          {emailInput}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.verifiedTag, { backgroundColor: `${colors.primary}18` }]}>
                      <ShieldCheck size={13} color={colors.primary} />
                      <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                        {isHi ? 'लिंक्ड' : 'Linked'}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Input
                    label={isHi ? 'ईमेल पता (रसीद के लिए)' : 'Email Address (For Receipts)'}
                    placeholder="player@example.com"
                    value={emailInput}
                    onChangeText={v => {
                      setEmailInput(v);
                      if (errors.email) setErrors(prev => ({ ...prev, email: undefined }));
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    leftIcon={<Mail size={16} color={colors.mutedForeground} />}
                    error={errors.email}
                    containerStyle={{ marginTop: 12, marginBottom: 0 }}
                  />
                )}

                <View style={[styles.toggleRow, { borderTopColor: colors.border }]}>
                  <View style={styles.toggleRowLeft}>
                    <MessageCircle size={18} color="#25D366" />
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyBold">
                        {isHi ? 'WhatsApp मैच पास और अलर्ट' : 'WhatsApp Match Passes & Alerts'}
                      </Text>
                      <Text variant="caption" color={colors.mutedForeground}>
                        {isHi
                          ? 'तुरंत QR एंट्री पास और स्लॉट रिमाइंडर पाएं'
                          : 'Receive instant QR entry tickets & slot reminders'}
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={whatsappGranted}
                    onValueChange={val => {
                      haptic.selection();
                      setWhatsappGranted(val);
                    }}
                    trackColor={{ false: colors.border, true: '#25D366' }}
                  />
                </View>
              </View>

              {/* 4. Sports & Playing Identity */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <SectionHeading
                  icon={<Trophy size={17} color={colors.primary} />}
                  title={isHi ? 'खेल और प्लेइंग प्रोफ़ाइल' : 'Sports & Playing Identity'}
                />

                <Text
                  variant="subheadline"
                  color={colors.mutedForeground}
                  style={styles.fieldLabel}
                >
                  {isHi ? 'पसंदीदा खेल (कई चुनें)' : 'Favorite Sports (Select multiple)'}
                </Text>
                <View style={styles.chipWrap}>
                  {editableSports.map(sport => {
                    const active = preferredSports.includes(sport.key);
                    const displayLabel = sport.key
                      .replace('_', ' ')
                      .toLowerCase()
                      .replace(/\b\w/g, c => c.toUpperCase());
                    return (
                      <TouchableOpacity
                        key={sport.key}
                        onPress={() => toggleSport(sport.key)}
                        activeOpacity={0.75}
                        style={[
                          styles.choiceChip,
                          {
                            backgroundColor: active ? colors.primary : colors.muted,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 13 }}>{sport.emoji}</Text>
                        <Text
                          variant="caption"
                          style={{
                            fontWeight: '700',
                            color: active ? '#FFFFFF' : colors.foreground,
                          }}
                        >
                          {displayLabel}
                        </Text>
                        {active && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text
                  variant="subheadline"
                  color={colors.mutedForeground}
                  style={[styles.fieldLabel, { marginTop: 16 }]}
                >
                  {isHi ? 'कौशल स्तर' : 'Skill Level'}
                </Text>
                <View style={styles.chipWrap}>
                  {SKILL_LEVEL_OPTIONS.map(opt => {
                    const active = skillLevel === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        onPress={() => {
                          haptic.selection();
                          setSkillLevel(active ? '' : opt.value);
                        }}
                        activeOpacity={0.75}
                        style={[
                          styles.choiceChip,
                          {
                            backgroundColor: active ? `${colors.primary}18` : colors.muted,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          variant="caption"
                          style={{
                            fontWeight: active ? '800' : '600',
                            color: active ? colors.primary : colors.foreground,
                          }}
                        >
                          {isHi ? opt.labelHi : opt.labelEn}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.twoColRow}>
                  <Input
                    label={isHi ? 'प्लेइंग रोल / पोजीशन' : 'Playing Role / Position'}
                    placeholder={isHi ? 'जैसे: ऑलराउंडर' : 'e.g. All-Rounder'}
                    value={playingPosition}
                    onChangeText={setPlayingPosition}
                    maxLength={60}
                    containerStyle={{ flex: 2, marginBottom: 0 }}
                  />
                  <Input
                    label={isHi ? 'जर्सी नं.' : 'Jersey #'}
                    placeholder="10"
                    value={jerseyNumber}
                    onChangeText={v => {
                      setJerseyNumber(v.replace(/[^0-9]/g, '').slice(0, 2));
                      if (errors.jerseyNumber) {
                        setErrors(prev => ({ ...prev, jerseyNumber: undefined }));
                      }
                    }}
                    keyboardType="number-pad"
                    maxLength={2}
                    leftIcon={<Hash size={15} color={colors.mutedForeground} />}
                    error={errors.jerseyNumber}
                    containerStyle={{ flex: 1, marginBottom: 0 }}
                  />
                </View>

                <Text
                  variant="subheadline"
                  color={colors.mutedForeground}
                  style={[styles.fieldLabel, { marginTop: 16 }]}
                >
                  {isHi ? 'पसंदीदा खेलने का समय' : 'Preferred Time Window'}
                </Text>
                <View style={styles.chipWrap}>
                  {TIME_SLOT_OPTIONS.map(opt => {
                    const active = preferredTimeSlot === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        onPress={() => {
                          haptic.selection();
                          setPreferredTimeSlot(active ? '' : opt.value);
                        }}
                        activeOpacity={0.75}
                        style={[
                          styles.choiceChip,
                          {
                            backgroundColor: active ? `${colors.primary}18` : colors.muted,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          variant="caption"
                          style={{
                            fontWeight: active ? '800' : '600',
                            color: active ? colors.primary : colors.foreground,
                          }}
                        >
                          {isHi ? opt.labelHi : opt.labelEn}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* 5. Home Location & Language */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <SectionHeading
                  icon={<MapPin size={17} color={colors.primary} />}
                  title={isHi ? 'होम लोकेशन और भाषा' : 'Home Location & Language'}
                />

                <Input
                  label={isHi ? 'पसंदीदा शहर' : 'Home City'}
                  placeholder={isHi ? 'जैसे: बैतूल, बेंगलुरु' : 'e.g. Betul, Bengaluru'}
                  value={preferredCity}
                  onChangeText={setPreferredCity}
                  maxLength={60}
                  leftIcon={<MapPin size={16} color={colors.mutedForeground} />}
                />

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.cityQuickRow}
                >
                  {cityChoices.map(cityName => {
                    const active = preferredCity.trim().toLowerCase() === cityName.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={cityName}
                        onPress={() => {
                          haptic.selection();
                          setPreferredCity(cityName);
                        }}
                        style={[
                          styles.choiceChip,
                          {
                            backgroundColor: active ? `${colors.primary}18` : colors.muted,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          variant="caption"
                          style={{
                            fontWeight: active ? '800' : '600',
                            color: active ? colors.primary : colors.foreground,
                          }}
                        >
                          {cityName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <Input
                  label={isHi ? 'इलाका / मोहल्ला' : 'Home Area / Locality'}
                  placeholder={isHi ? 'जैसे: सिविल लाइंस, इंदिरानगर' : 'e.g. Civil Lines, Indiranagar'}
                  value={area}
                  onChangeText={setArea}
                  maxLength={80}
                  containerStyle={{ marginTop: 12 }}
                />

                <View style={styles.langRow}>
                  <View style={styles.toggleRowLeft}>
                    <Globe size={17} color={colors.primary} />
                    <Text variant="bodyBold">{isHi ? 'ऐप की भाषा' : 'App Language'}</Text>
                  </View>
                  <View style={styles.chipWrap}>
                    {(
                      [
                        { code: 'en', label: 'English' },
                        { code: 'hi', label: 'हिन्दी' },
                      ] as const
                    ).map(item => {
                      const active = preferredLocale === item.code;
                      return (
                        <TouchableOpacity
                          key={item.code}
                          onPress={() => {
                            haptic.selection();
                            setPreferredLocale(item.code);
                          }}
                          style={[
                            styles.choiceChip,
                            {
                              backgroundColor: active ? colors.primary : colors.muted,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            variant="caption"
                            style={{
                              fontWeight: '700',
                              color: active ? '#FFFFFF' : colors.foreground,
                            }}
                          >
                            {item.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>

              {/* 6. Emergency Contact */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <SectionHeading
                  icon={<ShieldAlert size={17} color={colors.primary} />}
                  title={isHi ? 'आपातकालीन संपर्क' : 'Emergency Contact'}
                />
                <Text variant="caption" color={colors.mutedForeground} style={{ marginBottom: 12 }}>
                  {isHi
                    ? 'टूर्नामेंट और मैदान सुरक्षा के लिए वैकल्पिक आपातकालीन संपर्क विवरण।'
                    : 'Optional safety contact shown only for match & tournament organizers when needed.'}
                </Text>

                <Input
                  label={isHi ? 'संपर्क व्यक्ति का नाम' : 'Contact Person Name'}
                  placeholder={isHi ? 'जैसे: अमित वर्मा' : 'e.g. Amit Sharma'}
                  value={emergencyContactName}
                  onChangeText={setEmergencyContactName}
                  maxLength={60}
                />

                <Input
                  label={isHi ? 'आपातकालीन फ़ोन नंबर' : 'Emergency Phone Number'}
                  placeholder="+919811122233"
                  value={emergencyContactPhone}
                  onChangeText={v => {
                    setEmergencyContactPhone(v);
                    if (errors.emergencyContactPhone) {
                      setErrors(prev => ({ ...prev, emergencyContactPhone: undefined }));
                    }
                  }}
                  keyboardType="phone-pad"
                  maxLength={16}
                  error={errors.emergencyContactPhone}
                  containerStyle={{ marginBottom: 0 }}
                />
              </View>
            </ScrollView>

            {/* Bottom Sticky Save Bar */}
            <View
              style={[
                styles.bottomBar,
                {
                  backgroundColor: colors.card,
                  borderTopColor: colors.border,
                  paddingBottom: Math.max(insets.bottom, 16),
                },
              ]}
            >
              <View
                style={[
                  styles.bottomInner,
                  { maxWidth: readableMaxWidth, paddingHorizontal: horizontalPadding },
                ]}
              >
                <Button
                  title={
                    saving
                      ? isHi
                        ? 'सहेजा जा रहा है...'
                        : 'Saving Profile...'
                      : isHi
                        ? 'सभी बदलाव सहेजें'
                        : 'Save All Changes'
                  }
                  variant="primary"
                  style={{ width: '100%' }}
                  loading={saving}
                  disabled={saving}
                  icon={<Sparkles size={17} color="#FFFFFF" />}
                  onPress={handleSave}
                />
              </View>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

function SectionHeading({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <View style={styles.sectionHeading}>
      {icon}
      <Text variant="title3" style={{ fontWeight: '800' }}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scrollContent: {
    paddingTop: 14,
    paddingBottom: 32,
    gap: 16,
  },
  sectionCard: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  avatarPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  clearAvatarBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingVertical: 2,
  },
  presetRow: {
    gap: 8,
    paddingTop: 14,
    paddingBottom: 2,
  },
  presetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  fieldLabel: {
    marginBottom: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choiceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  lockedFieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  lockedFieldLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toggleRowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  twoColRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 14,
  },
  cityQuickRow: {
    gap: 8,
    marginTop: -4,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  bottomInner: {
    width: '100%',
    alignSelf: 'center',
  },
});
