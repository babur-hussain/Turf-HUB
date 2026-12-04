import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import {
  BottomSheet,
  Screen,
  Header,
  Text,
  Card,
  Button,
  MoneyText,
  Input,
  MOTION,
  TactilePressable,
  useTheme,
  useAuth,
  useQuery,
  useQueryClient,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import {
  Clock,
  Calendar,
  ShieldCheck,
  CheckCircle2,
  Tag,
  Sparkles,
  Plus,
  Minus,
  Trash2,
  Users,
  CreditCard,
  Smartphone,
  Check,
  MessageCircle,
  Phone,
  AlertCircle,
  User,
  X,
} from 'lucide-react-native';

interface AmenityOption {
  id: string;
  name: string;
  description: string;
  pricePaise: number;
  icon: string;
}

const AVAILABLE_AMENITIES: AmenityOption[] = [
  {
    id: 'ball',
    name: 'Match Ball Rental',
    description: 'Pro tournament match-grade football / cricket ball',
    pricePaise: 10000, // ₹100
    icon: '⚽',
  },
  {
    id: 'bibs',
    name: 'Team Bibs Set (10 pcs)',
    description: 'Fresh sanitized bibs (5 Neon Green vs 5 Electric Orange)',
    pricePaise: 15000, // ₹150
    icon: '🎽',
  },
  {
    id: 'water',
    name: 'Chilled Mineral Water (20L)',
    description: 'Fresh sealed dispenser drum with paper cups',
    pricePaise: 10000, // ₹100
    icon: '💧',
  },
  {
    id: 'video',
    name: 'Full HD Match Recording',
    description: 'Elevated wide-angle tripod setup + cloud highlights link',
    pricePaise: 25000, // ₹250
    icon: '🎥',
  },
  {
    id: 'referee',
    name: 'Certified Referee / Umpire',
    description: 'Official whistle, cards, scorekeeping & fair play management',
    pricePaise: 40000, // ₹400
    icon: '🏁',
  },
  {
    id: 'firstaid',
    name: 'First Aid & Pain Relief Kit',
    description: 'Instant freeze spray, crepe bandages & antiseptic wipes',
    pricePaise: 8000, // ₹80
    icon: '🩹',
  },
];

interface PlayerEntry {
  name: string;
  phone: string;
  role: 'Captain' | 'Vice-Captain' | 'Player';
}

export default function BookingCheckoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, radii } = useTheme();
  const { user, refreshSession } = useAuth();
  const queryClient = useQueryClient();

  // Fetch full user profile from /me to see if phone is available on server
  const { data: profile } = useQuery({
    queryKey: ['user-profile', user?.uid],
    queryFn: async () => {
      return mobileApi.get<any>('/me');
    },
    enabled: !!user,
    staleTime: 60 * 1000,
  });

  const profilePhoneRaw = profile?.phone || user?.phone || '';
  const initialHostDigits = profilePhoneRaw.replace(/^\+91/, '').replace(/\D/g, '');

  const [hostPhone, setHostPhone] = useState(initialHostDigits);
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [savePhoneToProfile, setSavePhoneToProfile] = useState(true);

  // Modal prompt state when host taps "Lock In & Pay" without a phone
  const [phoneModalVisible, setPhoneModalVisible] = useState(false);
  const [modalPhone, setModalPhone] = useState('');
  const [modalPhoneError, setModalPhoneError] = useState('');
  const [modalSaveToProfile, setModalSaveToProfile] = useState(true);

  // When profile loads asynchronously, populate hostPhone if still empty
  useEffect(() => {
    if (!hostPhone && profilePhoneRaw) {
      const digits = profilePhoneRaw.replace(/^\+91/, '').replace(/\D/g, '');
      if (digits) {
        setHostPhone(digits);
      }
    }
  }, [profilePhoneRaw]);

  // Sync Captain phone in players roster
  useEffect(() => {
    if (hostPhone) {
      setPlayers(prev => {
        if (!prev || prev.length === 0) return prev;
        const next = [...prev];
        next[0] = {
          ...next[0],
          name: next[0].name || user?.name || profile?.name || 'You (Host)',
          phone: hostPhone.length === 10 ? `+91${hostPhone}` : hostPhone,
        };
        return next;
      });
    }
  }, [hostPhone]);

  const sanitizePhoneDigits = (val: string): string => {
    return val.replace(/\D/g, '');
  };

  const isValidIndianMobile = (val: string): boolean => {
    const digits = val.replace(/\D/g, '');
    if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
    if (digits.length === 12 && digits.startsWith('91'))
      return /^[6-9]\d{9}$/.test(digits.slice(2));
    return digits.length >= 10 && digits.length <= 13;
  };

  const toE164Phone = (val: string): string => {
    const digits = val.replace(/\D/g, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    return val.startsWith('+') ? val : `+91${digits}`;
  };

  const formatDisplayPhone = (raw: string): string => {
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) {
      return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
    }
    if (digits.length === 12 && digits.startsWith('91')) {
      const num = digits.slice(2);
      return `+91 ${num.slice(0, 5)} ${num.slice(5)}`;
    }
    return raw;
  };

  const hostDisplayName = user?.name || profile?.name || 'Turf Host Player';

  const params = useLocalSearchParams<{
    venueId?: string;
    venueName?: string;
    venueAddress?: string;
    groundId?: string;
    groundName?: string;
    sport?: string;
    slotId?: string;
    date?: string;
    startTime?: string;
    endTime?: string;
    pricePaise?: string;
  }>();

  const venueName = params.venueName || 'Turf Host Sports Arena';
  const groundName = params.groundName || 'Main Pitch';
  const sport = params.sport || 'FOOTBALL';
  const dateStr = params.date || new Date().toISOString().split('T')[0];
  const startTime = params.startTime || '07:00 PM';
  const endTime = params.endTime || '08:00 PM';
  const slotPricePaise = parseInt(params.pricePaise || '120000', 10);

  // 1. Slot Hold Timer (10 minutes countdown)
  const [secondsRemaining, setSecondsRemaining] = useState(600);
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsRemaining(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTimer = (totalSec: number) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 2. Add-on Amenities Selection
  const [selectedAmenities, setSelectedAmenities] = useState<Record<string, number>>({});

  const toggleAmenity = (id: string) => {
    haptic.selection();
    setSelectedAmenities(prev => {
      const next = { ...prev };
      if (next[id]) {
        delete next[id];
      } else {
        next[id] = 1;
      }
      return next;
    });
  };

  const updateAmenityQty = (id: string, delta: number) => {
    haptic.selection();
    setSelectedAmenities(prev => {
      const current = prev[id] || 0;
      const nextQty = current + delta;
      const next = { ...prev };
      if (nextQty <= 0) {
        delete next[id];
      } else {
        next[id] = nextQty;
      }
      return next;
    });
  };

  const addOnsTotalPaise = useMemo(() => {
    return Object.entries(selectedAmenities).reduce((sum, [id, qty]) => {
      const item = AVAILABLE_AMENITIES.find(a => a.id === id);
      return sum + (item ? item.pricePaise * qty : 0);
    }, 0);
  }, [selectedAmenities]);

  // 3. Squad & Player Details
  const [teamName, setTeamName] = useState('');
  const [rosterMode, setRosterMode] = useState<'later' | 'now'>('later');
  const [players, setPlayers] = useState<PlayerEntry[]>([
    {
      name: user?.name || 'You (Host)',
      phone: user?.phone || '',
      role: 'Captain',
    },
  ]);

  const addPlayerRow = () => {
    haptic.selection();
    setPlayers(prev => [
      ...prev,
      {
        name: '',
        phone: '',
        role: 'Player',
      },
    ]);
  };

  const updatePlayer = (index: number, field: keyof PlayerEntry, val: string) => {
    setPlayers(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: val };
      return next;
    });
  };

  const removePlayer = (index: number) => {
    haptic.selection();
    if (players.length <= 1) return;
    setPlayers(prev => prev.filter((_, i) => i !== index));
  };

  // 4. Offers & Promo Codes
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountPaise: number;
    description: string;
  } | null>(null);
  const [couponError, setCouponError] = useState('');

  const applyCouponCode = (codeToApply: string) => {
    haptic.selection();
    const clean = codeToApply.trim().toUpperCase();
    setCouponError('');

    if (clean === 'FIRSTMATCH') {
      setAppliedCoupon({
        code: 'FIRSTMATCH',
        discountPaise: 15000, // ₹150 OFF
        description: 'First Match Special: ₹150 OFF applied',
      });
      haptic.success();
    } else if (clean === 'TURF100') {
      setAppliedCoupon({
        code: 'TURF100',
        discountPaise: 10000, // ₹100 OFF
        description: 'Flat ₹100 OFF applied',
      });
      haptic.success();
    } else if (clean === 'TURFHUB20') {
      const discount = Math.min(30000, Math.round(slotPricePaise * 0.2));
      setAppliedCoupon({
        code: 'TURFHUB20',
        discountPaise: discount,
        description: '20% Mega Match Discount applied',
      });
      haptic.success();
    } else {
      setCouponError('Invalid coupon code. Try FIRSTMATCH or TURF100.');
      haptic.error();
    }
  };

  const removeCoupon = () => {
    haptic.selection();
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
  };

  // 5. Special Notes & WhatsApp Match Pass
  const [matchNotes, setMatchNotes] = useState('');
  const [whatsAppUpdates, setWhatsAppUpdates] = useState(true);

  // 6. Payment Method
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking' | 'mock'>('upi');

  // 7. Calculations (All Integer Paise)
  const couponDiscountPaise = appliedCoupon ? appliedCoupon.discountPaise : 0;
  const subtotalPaise = slotPricePaise + addOnsTotalPaise;
  const totalPayablePaise = Math.max(0, subtotalPaise - couponDiscountPaise);

  // 8. Booking Execution
  const [submitting, setSubmitting] = useState(false);

  const handleConfirmAndPay = async () => {
    // 1. Ensure at least one valid mobile number of the host is provided
    const digits = hostPhone.replace(/\D/g, '');
    if (!isValidIndianMobile(digits)) {
      haptic.error();
      setPhoneError('Please enter a valid 10-digit mobile number');
      setModalPhone(digits);
      setModalPhoneError('');
      setModalSaveToProfile(savePhoneToProfile);
      setPhoneModalVisible(true);
      return;
    }

    // 2. Proceed with booking execution
    await executeBooking(digits, savePhoneToProfile);
  };

  const executeBooking = async (phoneDigits: string, shouldSaveProfile: boolean) => {
    if (!params.groundId || !params.slotId) {
      Alert.alert('Booking Error', 'Missing ground or slot identifier. Please reselect slot.');
      return;
    }

    const formattedPhone = toE164Phone(phoneDigits);
    setSubmitting(true);
    haptic.selection();

    // Smartly update phone in user profile in backend if requested
    if (shouldSaveProfile && (!profile?.phone || profile.phone !== formattedPhone)) {
      mobileApi
        .patch('/me', { phone: formattedPhone })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ['user-profile', user?.uid] });
          refreshSession().catch(() => {});
        })
        .catch(err => {
          console.warn('Profile phone sync notice:', err?.message);
        });
    }

    try {
      // Build addOns payload
      const addOnsPayload = Object.entries(selectedAmenities).map(([id, qty]) => {
        const item = AVAILABLE_AMENITIES.find(a => a.id === id);
        return {
          id,
          name: item?.name || id,
          pricePaise: item?.pricePaise || 0,
          quantity: qty,
        };
      });

      // Build players payload (if custom roster filled)
      const validPlayers =
        rosterMode === 'now'
          ? players
              .filter(p => p.name.trim().length > 0)
              .map(p => ({
                name: p.name.trim(),
                phone: p.phone.trim() || undefined,
                role: p.role,
              }))
          : undefined;

      const bookingPayload = {
        groundId: params.groundId,
        slotIds: [params.slotId],
        date: dateStr,
        customer: {
          name: hostDisplayName,
          phone: formattedPhone,
          email: user?.email || profile?.email,
        },
        addOns: addOnsPayload.length > 0 ? addOnsPayload : undefined,
        players: validPlayers && validPlayers.length > 0 ? validPlayers : undefined,
        teamName: teamName.trim() || undefined,
        notes: matchNotes.trim() || undefined,
        couponCode: appliedCoupon?.code || undefined,
      };

      const bookingRes = await mobileApi.post<{
        bookingId: string;
        bookingCode: string;
        totalPaise: number;
        gatewayOrderId?: string;
        isMock?: boolean;
      }>('/bookings', bookingPayload);

      // Sync WhatsApp notification preferences if enabled
      if (whatsAppUpdates) {
        mobileApi
          .patch('/me/whatsapp-consent', { granted: true, source: 'BOOKING' })
          .catch(() => {});
      }

      // Handle immediate mock / test payment auto-sync
      if (bookingRes.isMock || paymentMethod === 'mock') {
        await mobileApi
          .post(`/bookings/${bookingRes.bookingId}/payment/sync`, {
            orderId: bookingRes.gatewayOrderId || `ord_mock_${Date.now()}`,
            paymentId: `pay_mock_${Date.now()}`,
            signature: 'dev_mock_signature',
          })
          .catch(() => {});

        queryClient.invalidateQueries({ queryKey: ['active-booking'] });
        queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
        queryClient.invalidateQueries({ queryKey: ['booking-detail', bookingRes.bookingId] });

        haptic.success();
        router.replace(`/bookings/${bookingRes.bookingId}` as any);
        return;
      }

      // Handle Razorpay (UPI, Cards, NetBanking) checkout via secure hosted session
      const redirectUrl = Linking.createURL(`bookings/${bookingRes.bookingId}`);
      const checkoutUrl = `https://server.turfhub.lfvs.in/v1/bookings/${bookingRes.bookingId}/checkout-page?redirectUrl=${encodeURIComponent(redirectUrl)}`;

      let isConfirmedAndNavigated = false;
      const pollTimer = setInterval(async () => {
        if (isConfirmedAndNavigated) return;
        try {
          const pollRes = await mobileApi.get<{ status: string }>(
            `/bookings/${bookingRes.bookingId}`,
          );
          if (pollRes.status === 'CONFIRMED') {
            isConfirmedAndNavigated = true;
            clearInterval(pollTimer);
            try {
              WebBrowser.dismissAuthSession();
            } catch {
              // ignore session dismiss error
            }

            queryClient.invalidateQueries({ queryKey: ['active-booking'] });
            queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
            queryClient.invalidateQueries({ queryKey: ['booking-detail', bookingRes.bookingId] });
            queryClient.invalidateQueries({ queryKey: ['venue-availability'] });

            haptic.success();
            router.replace(`/bookings/${bookingRes.bookingId}` as any);
          }
        } catch {
          // background poll ignore
        }
      }, 1500);

      try {
        await WebBrowser.openAuthSessionAsync(checkoutUrl, redirectUrl);
      } finally {
        clearInterval(pollTimer);
      }

      if (!isConfirmedAndNavigated) {
        // Verify confirmed status from backend
        try {
          const verifyRes = await mobileApi.get<{ status: string }>(
            `/bookings/${bookingRes.bookingId}`,
          );
          if (verifyRes.status === 'CONFIRMED') {
            isConfirmedAndNavigated = true;
            queryClient.invalidateQueries({ queryKey: ['active-booking'] });
            queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
            queryClient.invalidateQueries({ queryKey: ['booking-detail', bookingRes.bookingId] });
            queryClient.invalidateQueries({ queryKey: ['venue-availability'] });

            haptic.success();
            router.replace(`/bookings/${bookingRes.bookingId}` as any);
            return;
          }
        } catch {
          // Continue to fallback alert
        }

        // If user closed or payment is still pending
        Alert.alert(
          'Payment Incomplete',
          'Your payment has not completed yet. Your slot hold is still active for a few minutes. You can retry paying or select another payment option.',
          [
            { text: 'Try Again' },
            {
              text: 'View Booking',
              onPress: () => router.replace(`/bookings/${bookingRes.bookingId}` as any),
            },
          ],
        );
      }
    } catch (err: any) {
      haptic.error();
      Alert.alert(
        'Booking Unsuccessful',
        err?.message ||
          'Unable to confirm booking. The slot hold may have expired. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']} style={{ backgroundColor: colors.background }}>
      <Header title="Confirm Match Booking" subtitle={venueName} onBack={() => router.back()} />

      {/* 1. Slot Hold Banner */}
      <View
        style={[
          styles.holdBanner,
          {
            backgroundColor: secondsRemaining < 60 ? '#EF444422' : `${colors.primary}18`,
            borderColor: secondsRemaining < 60 ? '#EF4444' : `${colors.primary}50`,
          },
        ]}
      >
        <Clock size={16} color={secondsRemaining < 60 ? '#EF4444' : colors.primary} />
        <Text
          variant="subheadline"
          color={secondsRemaining < 60 ? '#EF4444' : colors.primary}
          style={[styles.holdText, { fontWeight: '600' }]}
        >
          Slot held for {formatTimer(secondsRemaining)} — complete checkout to lock in
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* 2. Match Details Card */}
        <Card variant="outlined" style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
                {groundName}
              </Text>
              <Text variant="subheadline" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                {venueName}
              </Text>
            </View>
            <View style={[styles.sportTag, { backgroundColor: `${colors.primary}20` }]}>
              <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                {sport}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.matchMetaRow}>
            <View style={styles.metaItem}>
              <Calendar size={16} color={colors.mutedForeground} />
              <Text
                variant="body"
                color={colors.foreground}
                style={{ marginLeft: 6, fontWeight: '600' }}
              >
                {dateStr}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Clock size={16} color={colors.mutedForeground} />
              <Text
                variant="body"
                color={colors.foreground}
                style={{ marginLeft: 6, fontWeight: '600' }}
              >
                {startTime} - {endTime}
              </Text>
            </View>
          </View>
        </Card>

        {/* 2b. Host Contact Details (At least one mobile number is required!) */}
        <View style={styles.sectionTitleRow}>
          <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
            Host Contact & WhatsApp Pass
          </Text>
          <Text variant="caption" color={colors.mutedForeground}>
            Required for gate entry
          </Text>
        </View>

        {initialHostDigits && !isEditingPhone ? (
          <Card variant="outlined" style={styles.card}>
            <View style={styles.hostProfileRow}>
              <View style={[styles.hostAvatar, { backgroundColor: `${colors.primary}20` }]}>
                <User size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text variant="bodyBold" color={colors.foreground}>
                    {hostDisplayName}
                  </Text>
                  <View style={[styles.verifiedBadge, { backgroundColor: '#10B98120' }]}>
                    <ShieldCheck size={12} color="#10B981" />
                    <Text
                      variant="caption"
                      color="#10B981"
                      style={{ fontWeight: '700', marginLeft: 3 }}
                    >
                      Profile Number
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                  <Phone size={13} color={colors.mutedForeground} />
                  <Text
                    variant="body"
                    color={colors.foreground}
                    style={{ marginLeft: 6, fontWeight: '600' }}
                  >
                    {formatDisplayPhone(hostPhone || initialHostDigits)}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => {
                  haptic.selection();
                  setIsEditingPhone(true);
                }}
                style={[styles.editPhoneBtn, { borderColor: colors.border }]}
              >
                <Text variant="caption" color={colors.primary} style={{ fontWeight: '600' }}>
                  Change
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.hostNoteRow}>
              <MessageCircle size={14} color="#25D366" />
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ marginLeft: 6, flex: 1 }}
              >
                Match pass, venue directions & booking ID will be delivered to this number.
              </Text>
            </View>
          </Card>
        ) : (
          <Card
            variant="outlined"
            style={[
              styles.card,
              {
                borderColor: phoneError ? colors.destructive : '#F59E0B70',
                backgroundColor: phoneError ? '#EF44440A' : '#F59E0B0A',
              },
            ]}
          >
            <View style={styles.phoneRequiredHeader}>
              <View
                style={[
                  styles.alertIconCircle,
                  { backgroundColor: phoneError ? '#EF444420' : '#F59E0B20' },
                ]}
              >
                <AlertCircle size={18} color={phoneError ? colors.destructive : '#F59E0B'} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text variant="bodyBold" color={colors.foreground}>
                  {initialHostDigits
                    ? 'Alternate Host Contact Number'
                    : 'Host Mobile Number Required'}
                </Text>
                <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                  {initialHostDigits
                    ? 'Enter an alternate contact number for this match.'
                    : 'Your profile has no mobile number yet. Please provide a mobile number to proceed with booking.'}
                </Text>
              </View>
              {initialHostDigits && (
                <TouchableOpacity
                  onPress={() => {
                    haptic.selection();
                    setIsEditingPhone(false);
                    setHostPhone(initialHostDigits);
                    setPhoneError('');
                  }}
                  style={{ padding: 4 }}
                >
                  <X size={18} color={colors.mutedForeground} />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.phoneInputContainer}>
              <View
                style={[
                  styles.countryCodeBox,
                  { borderColor: colors.border, backgroundColor: colors.card },
                ]}
              >
                <Text style={{ fontSize: 16 }}>🇮🇳</Text>
                <Text variant="bodyBold" color={colors.foreground} style={{ marginLeft: 4 }}>
                  +91
                </Text>
              </View>

              <TextInput
                style={[
                  styles.phoneTextInput,
                  {
                    backgroundColor: colors.card,
                    borderColor: phoneError ? colors.destructive : colors.border,
                    color: colors.foreground,
                  },
                ]}
                placeholder="10-digit mobile number"
                placeholderTextColor={colors.mutedForeground}
                keyboardType="phone-pad"
                maxLength={10}
                value={hostPhone}
                onChangeText={v => {
                  const cleaned = sanitizePhoneDigits(v);
                  setHostPhone(cleaned);
                  if (phoneError) setPhoneError('');
                }}
              />
            </View>

            {phoneError ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                <AlertCircle size={13} color={colors.destructive} />
                <Text
                  variant="caption"
                  color={colors.destructive}
                  style={{ marginLeft: 4, fontWeight: '600' }}
                >
                  {phoneError}
                </Text>
              </View>
            ) : hostPhone.length === 10 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                <CheckCircle2 size={13} color="#10B981" />
                <Text
                  variant="caption"
                  color="#10B981"
                  style={{ marginLeft: 4, fontWeight: '600' }}
                >
                  Valid 10-digit mobile number
                </Text>
              </View>
            ) : null}

            {!initialHostDigits && (
              <View style={styles.saveProfileRow}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text
                    variant="subheadline"
                    color={colors.foreground}
                    style={{ fontWeight: '600' }}
                  >
                    Save to My Profile
                  </Text>
                  <Text variant="caption" color={colors.mutedForeground}>
                    Auto-fill for future bookings so you do not have to type it again.
                  </Text>
                </View>
                <Switch
                  value={savePhoneToProfile}
                  onValueChange={setSavePhoneToProfile}
                  trackColor={{ false: colors.border, true: colors.primary }}
                />
              </View>
            )}
          </Card>
        )}

        {/* 3. Add-on Amenities */}
        <View style={styles.sectionTitleRow}>
          <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
            Add-on Amenities & Equipment
          </Text>
          <Text variant="caption" color={colors.mutedForeground}>
            Optional match gear
          </Text>
        </View>

        <View style={styles.amenitiesList}>
          {AVAILABLE_AMENITIES.map(amenity => {
            const qty = selectedAmenities[amenity.id] || 0;
            const isSelected = qty > 0;
            return (
              <TouchableOpacity
                key={amenity.id}
                activeOpacity={0.8}
                onPress={() => toggleAmenity(amenity.id)}
                style={[
                  styles.amenityCard,
                  {
                    borderColor: isSelected ? colors.primary : colors.border,
                    backgroundColor: isSelected ? `${colors.primary}0D` : colors.card,
                    borderRadius: radii.md,
                  },
                ]}
              >
                <View style={styles.amenityIconContainer}>
                  <Text style={{ fontSize: 24 }}>{amenity.icon}</Text>
                </View>

                <View style={{ flex: 1, marginHorizontal: 10 }}>
                  <Text variant="body" color={colors.foreground} style={{ fontWeight: '600' }}>
                    {amenity.name}
                  </Text>
                  <Text
                    variant="caption"
                    color={colors.mutedForeground}
                    numberOfLines={2}
                    style={{ marginTop: 2 }}
                  >
                    {amenity.description}
                  </Text>
                  <View style={{ marginTop: 4 }}>
                    <MoneyText
                      paise={amenity.pricePaise}
                      variant="subheadline"
                      color={colors.primary}
                    />
                  </View>
                </View>

                {isSelected ? (
                  <View style={styles.qtyControls}>
                    <TouchableOpacity
                      onPress={e => {
                        e.stopPropagation();
                        updateAmenityQty(amenity.id, -1);
                      }}
                      style={[styles.qtyBtn, { backgroundColor: colors.muted }]}
                    >
                      <Minus size={14} color={colors.foreground} />
                    </TouchableOpacity>
                    <Text variant="bodyBold" color={colors.foreground} style={styles.qtyText}>
                      {qty}
                    </Text>
                    <TouchableOpacity
                      onPress={e => {
                        e.stopPropagation();
                        updateAmenityQty(amenity.id, 1);
                      }}
                      style={[styles.qtyBtn, { backgroundColor: colors.primary }]}
                    >
                      <Plus size={14} color="#000" />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => toggleAmenity(amenity.id)}
                    style={[styles.addBtn, { borderColor: colors.primary }]}
                  >
                    <Plus size={14} color={colors.primary} />
                    <Text
                      variant="caption"
                      color={colors.primary}
                      style={{ marginLeft: 4, fontWeight: '700' }}
                    >
                      ADD
                    </Text>
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 4. Squad & Players Setup */}
        <View style={styles.sectionTitleRow}>
          <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
            Squad & Match Setup
          </Text>
        </View>

        <Card variant="outlined" style={styles.card}>
          <Input
            label="Team / Squad Name (Optional)"
            placeholder="e.g. Bangalore Strikers FC"
            value={teamName}
            onChangeText={setTeamName}
            containerStyle={{ marginBottom: 12 }}
          />

          <Text
            variant="subheadline"
            color={colors.foreground}
            style={{ marginBottom: 8, fontWeight: '600' }}
          >
            Player Details Configuration
          </Text>

          <View style={styles.rosterToggleContainer}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                haptic.selection();
                setRosterMode('later');
              }}
              style={[
                styles.rosterOption,
                rosterMode === 'later' && {
                  backgroundColor: `${colors.primary}20`,
                  borderColor: colors.primary,
                },
                { borderRadius: radii.sm },
              ]}
            >
              <CheckCircle2
                size={16}
                color={rosterMode === 'later' ? colors.primary : colors.mutedForeground}
              />
              <View style={{ marginLeft: 8, flex: 1 }}>
                <Text
                  variant="body"
                  color={rosterMode === 'later' ? colors.primary : colors.foreground}
                  style={{ fontWeight: '600' }}
                >
                  Configure Later (Recommended)
                </Text>
                <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                  Instant lock-in. Add or invite squad mates via Match Pass after payment.
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                haptic.selection();
                setRosterMode('now');
              }}
              style={[
                styles.rosterOption,
                rosterMode === 'now' && {
                  backgroundColor: `${colors.primary}20`,
                  borderColor: colors.primary,
                },
                { borderRadius: radii.sm, marginTop: 8 },
              ]}
            >
              <Users
                size={16}
                color={rosterMode === 'now' ? colors.primary : colors.mutedForeground}
              />
              <View style={{ marginLeft: 8, flex: 1 }}>
                <Text
                  variant="body"
                  color={rosterMode === 'now' ? colors.primary : colors.foreground}
                  style={{ fontWeight: '600' }}
                >
                  Add Teammates Now
                </Text>
                <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                  Enter player names and contacts right now.
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          {rosterMode === 'now' && (
            <View style={{ marginTop: 14 }}>
              {players.map((player, idx) => (
                <View key={idx} style={[styles.playerRow, { borderColor: colors.border }]}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <TextInput
                      style={[
                        styles.smallInput,
                        { color: colors.foreground, borderColor: colors.border },
                      ]}
                      placeholder={`Player ${idx + 1} Name`}
                      placeholderTextColor={colors.mutedForeground}
                      value={player.name}
                      onChangeText={v => updatePlayer(idx, 'name', v)}
                    />
                    <TextInput
                      style={[
                        styles.smallInput,
                        { color: colors.foreground, borderColor: colors.border, marginTop: 6 },
                      ]}
                      placeholder="Mobile Number (Optional)"
                      placeholderTextColor={colors.mutedForeground}
                      keyboardType="phone-pad"
                      value={player.phone}
                      onChangeText={v => updatePlayer(idx, 'phone', v)}
                    />
                  </View>
                  {players.length > 1 && (
                    <TouchableOpacity onPress={() => removePlayer(idx)} style={styles.trashBtn}>
                      <Trash2 size={18} color={colors.destructive} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}

              <TouchableOpacity
                onPress={addPlayerRow}
                style={[styles.addPlayerBtn, { borderColor: colors.primary }]}
              >
                <Plus size={16} color={colors.primary} />
                <Text
                  variant="body"
                  color={colors.primary}
                  style={{ marginLeft: 6, fontWeight: '600' }}
                >
                  Add Another Player
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </Card>

        {/* 5. Offers & Coupons */}
        <View style={styles.sectionTitleRow}>
          <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
            Coupons & Offers
          </Text>
        </View>

        <Card variant="outlined" style={styles.card}>
          {appliedCoupon ? (
            <View style={[styles.appliedCouponRow, { backgroundColor: `${colors.primary}1A` }]}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Tag size={16} color={colors.primary} />
                  <Text variant="bodyBold" color={colors.primary} style={{ marginLeft: 6 }}>
                    {appliedCoupon.code}
                  </Text>
                </View>
                <Text variant="caption" color={colors.foreground} style={{ marginTop: 2 }}>
                  {appliedCoupon.description}
                </Text>
              </View>
              <TouchableOpacity onPress={removeCoupon}>
                <Text
                  variant="subheadline"
                  color={colors.destructive}
                  style={{ fontWeight: '700' }}
                >
                  REMOVE
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              <View style={styles.couponInputRow}>
                <TextInput
                  style={[
                    styles.couponTextInput,
                    {
                      backgroundColor: colors.card,
                      borderColor: couponError ? colors.destructive : colors.border,
                      color: colors.foreground,
                    },
                  ]}
                  placeholder="Enter Promo Code"
                  placeholderTextColor={colors.mutedForeground}
                  autoCapitalize="characters"
                  value={couponInput}
                  onChangeText={v => {
                    setCouponInput(v);
                    setCouponError('');
                  }}
                />
                <Button
                  title="Apply"
                  variant="primary"
                  onPress={() => applyCouponCode(couponInput)}
                  style={{ marginLeft: 8 }}
                />
              </View>

              {couponError ? (
                <Text variant="caption" color={colors.destructive} style={{ marginTop: 4 }}>
                  {couponError}
                </Text>
              ) : null}

              {/* Quick Coupon Chips */}
              <View style={styles.chipsRow}>
                {['FIRSTMATCH', 'TURF100', 'TURFHUB20'].map(code => (
                  <TouchableOpacity
                    key={code}
                    onPress={() => {
                      setCouponInput(code);
                      applyCouponCode(code);
                    }}
                    style={[styles.couponChip, { borderColor: `${colors.primary}60` }]}
                  >
                    <Sparkles size={12} color={colors.primary} />
                    <Text
                      variant="caption"
                      color={colors.primary}
                      style={{ marginLeft: 4, fontWeight: '700' }}
                    >
                      {code}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </Card>

        {/* 6. Special Requests & WhatsApp Notification */}
        <View style={styles.sectionTitleRow}>
          <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
            Match Notes & Updates
          </Text>
        </View>

        <Card variant="outlined" style={styles.card}>
          <TextInput
            style={[
              styles.notesInput,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                color: colors.foreground,
              },
            ]}
            placeholder="Special requests for turf manager (e.g. keep stadium floodlights high, extra ball pump)..."
            placeholderTextColor={colors.mutedForeground}
            multiline
            numberOfLines={3}
            value={matchNotes}
            onChangeText={setMatchNotes}
          />

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <MessageCircle size={16} color="#25D366" />
                <Text
                  variant="body"
                  color={colors.foreground}
                  style={{ marginLeft: 6, fontWeight: '600' }}
                >
                  WhatsApp Match Pass
                </Text>
              </View>
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                Instant QR check-in pass, directions & match alerts sent to your phone.
              </Text>
            </View>
            <Switch
              value={whatsAppUpdates}
              onValueChange={setWhatsAppUpdates}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
        </Card>

        {/* 7. Payment Options */}
        <View style={styles.sectionTitleRow}>
          <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
            Payment Method
          </Text>
        </View>

        <Card variant="outlined" style={styles.card}>
          {[
            {
              id: 'upi',
              label: 'UPI (GPay / PhonePe / Paytm / BHIM)',
              desc: 'Instant 0% fee payment with any UPI app',
              icon: Smartphone,
              recommended: true,
            },
            {
              id: 'card',
              label: 'Credit / Debit Card',
              desc: 'Visa, MasterCard, RuPay, Maestro',
              icon: CreditCard,
            },
            {
              id: 'mock',
              label: 'Instant Test / Sandbox Pay',
              desc: 'Simulate instant confirmed booking for testing',
              icon: Check,
            },
          ].map(opt => {
            const isSelected = paymentMethod === opt.id;
            const IconComp = opt.icon;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() => {
                  haptic.selection();
                  setPaymentMethod(opt.id as any);
                }}
                style={[
                  styles.paymentOption,
                  {
                    borderColor: isSelected ? colors.primary : colors.border,
                    backgroundColor: isSelected ? `${colors.primary}0D` : colors.card,
                    borderRadius: radii.sm,
                  },
                ]}
              >
                <IconComp size={20} color={isSelected ? colors.primary : colors.mutedForeground} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text variant="body" color={colors.foreground} style={{ fontWeight: '600' }}>
                      {opt.label}
                    </Text>
                    {opt.recommended && (
                      <View style={[styles.recBadge, { backgroundColor: '#10B98122' }]}>
                        <Text variant="caption" color="#10B981" style={{ fontWeight: '700' }}>
                          FASTEST
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                    {opt.desc}
                  </Text>
                </View>
                <View
                  style={[
                    styles.radioCircle,
                    {
                      borderColor: isSelected ? colors.primary : colors.border,
                      backgroundColor: isSelected ? colors.primary : 'transparent',
                    },
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </Card>

        {/* 8. Itemized Price Breakdown */}
        <View style={styles.sectionTitleRow}>
          <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
            Bill Summary
          </Text>
        </View>

        <Card variant="outlined" style={styles.card}>
          <View style={styles.billRow}>
            <Text variant="body" color={colors.mutedForeground}>
              Court Slot Fee
            </Text>
            <MoneyText paise={slotPricePaise} variant="bodyBold" color={colors.foreground} />
          </View>

          {addOnsTotalPaise > 0 && (
            <View style={styles.billRow}>
              <Text variant="body" color={colors.mutedForeground}>
                Add-on Amenities
              </Text>
              <MoneyText paise={addOnsTotalPaise} variant="bodyBold" color={colors.foreground} />
            </View>
          )}

          {couponDiscountPaise > 0 && (
            <View style={styles.billRow}>
              <Text variant="body" color="#10B981">
                Coupon Discount ({appliedCoupon?.code})
              </Text>
              <Text variant="bodyBold" color="#10B981">
                - ₹{(couponDiscountPaise / 100).toFixed(0)}
              </Text>
            </View>
          )}

          <View style={styles.billRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text variant="body" color={colors.mutedForeground}>
                Convenience Fee
              </Text>
              <View style={[styles.freeBadge, { backgroundColor: '#10B98122' }]}>
                <Text variant="caption" color="#10B981" style={{ fontWeight: '700' }}>
                  FREE
                </Text>
              </View>
            </View>
            <Text variant="body" color="#10B981" style={{ fontWeight: '600' }}>
              ₹0
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.billRow}>
            <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
              Total Amount Payable
            </Text>
            <MoneyText paise={totalPayablePaise} variant="title3" color={colors.primary} />
          </View>

          {/* Cancellation Policy Banner */}
          <View
            style={[styles.policyBox, { backgroundColor: colors.muted, borderRadius: radii.sm }]}
          >
            <ShieldCheck size={16} color={colors.primary} />
            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ marginLeft: 6, flex: 1 }}
            >
              Free cancellation up to 6 hours before slot start time. 100% instant refund.
            </Text>
          </View>
        </Card>

        {/* Space for bottom checkout bar */}
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* 9. Sticky Bottom Checkout Bar */}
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
        <View style={{ flex: 1 }}>
          <Text variant="caption" color={colors.mutedForeground}>
            Total Payable
          </Text>
          <MoneyText paise={totalPayablePaise} variant="title2" color={colors.primary} />
        </View>

        <Button
          title={submitting ? 'Confirming...' : 'Lock In & Pay'}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={handleConfirmAndPay}
          style={styles.payBtn}
        />
      </View>

      {/* Smart Host Mobile Number Required Sheet */}
      <BottomSheet visible={phoneModalVisible} onClose={() => setPhoneModalVisible(false)}>
        <View style={styles.modalHeaderRow}>
          <View style={[styles.modalIconWrap, { backgroundColor: `${colors.primary}20` }]}>
            <Phone size={22} color={colors.primary} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text variant="title3" color={colors.foreground} style={{ fontWeight: '700' }}>
              Host Mobile Number Required
            </Text>
            <Text variant="caption" color={colors.mutedForeground}>
              Essential for turf check-in & WhatsApp pass
            </Text>
          </View>
          <TactilePressable
            onPress={() => setPhoneModalVisible(false)}
            hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={20} color={colors.mutedForeground} />
          </TactilePressable>
        </View>

        <Text
          variant="body"
          color={colors.mutedForeground}
          style={{ marginTop: 12, lineHeight: 20 }}
        >
          At least one mobile number is necessary to confirm your booking. The turf manager needs
          this to verify your entry at the gate, and we will send your instant WhatsApp Match Pass
          here.
        </Text>

        <View style={[styles.phoneInputContainer, { marginTop: 16 }]}>
          <View
            style={[
              styles.countryCodeBox,
              { borderColor: colors.border, backgroundColor: colors.background },
            ]}
          >
            <Text style={{ fontSize: 16 }}>🇮🇳</Text>
            <Text variant="bodyBold" color={colors.foreground} style={{ marginLeft: 4 }}>
              +91
            </Text>
          </View>

          <TextInput
            style={[
              styles.phoneTextInput,
              {
                backgroundColor: colors.background,
                borderColor: modalPhoneError ? colors.destructive : colors.border,
                color: colors.foreground,
              },
            ]}
            placeholder="10-digit mobile number"
            placeholderTextColor={colors.mutedForeground}
            keyboardType="phone-pad"
            maxLength={10}
            autoFocus
            value={modalPhone}
            onChangeText={v => {
              setModalPhone(sanitizePhoneDigits(v));
              if (modalPhoneError) setModalPhoneError('');
            }}
          />
        </View>

        {modalPhoneError ? (
          <Text
            variant="caption"
            color={colors.destructive}
            style={{ marginTop: 6, fontWeight: '600' }}
          >
            {modalPhoneError}
          </Text>
        ) : null}

        {!initialHostDigits && (
          <View style={[styles.saveProfileRow, { marginTop: 14 }]}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text variant="subheadline" color={colors.foreground} style={{ fontWeight: '600' }}>
                Save to My Profile
              </Text>
              <Text variant="caption" color={colors.mutedForeground}>
                Keep in profile for future bookings
              </Text>
            </View>
            <Switch
              value={modalSaveToProfile}
              onValueChange={setModalSaveToProfile}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
        )}

        <Button
          title="Save & Proceed to Payment"
          variant="primary"
          hapticFeedback={false}
          onPress={() => {
            const digits = modalPhone.replace(/\D/g, '');
            if (!isValidIndianMobile(digits)) {
              haptic.error();
              setModalPhoneError('Please enter a valid 10-digit mobile number');
              return;
            }
            haptic.selection();
            setHostPhone(digits);
            setSavePhoneToProfile(modalSaveToProfile);
            setPhoneError('');
            setPhoneModalVisible(false);
            executeBooking(digits, modalSaveToProfile);
          }}
          style={{ marginTop: 20 }}
        />
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  holdBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  holdText: {
    marginLeft: 8,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 130,
  },
  card: {
    padding: 16,
    marginBottom: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  sportTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  divider: {
    height: 1,
    backgroundColor: '#ffffff15',
    marginVertical: 12,
  },
  matchMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 8,
    marginTop: 4,
  },
  amenitiesList: {
    marginBottom: 16,
    gap: 8,
  },
  amenityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
  },
  amenityIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#ffffff0a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    marginHorizontal: 10,
    minWidth: 16,
    textAlign: 'center',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  rosterToggleContainer: {
    gap: 8,
  },
  rosterOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    borderColor: '#ffffff15',
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  smallInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  trashBtn: {
    padding: 8,
  },
  addPlayerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 8,
    marginTop: 6,
  },
  appliedCouponRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 8,
  },
  couponInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  couponTextInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  couponChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    fontSize: 14,
    textAlignVertical: 'top',
    minHeight: 60,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paymentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    marginLeft: 8,
  },
  recBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  freeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  policyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    marginTop: 12,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  payBtn: {
    minWidth: 180,
  },
  hostProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hostAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  editPhoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  hostNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#ffffff10',
  },
  phoneRequiredHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  alertIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countryCodeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: 8,
    marginRight: 8,
  },
  phoneTextInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    letterSpacing: 1,
  },
  saveProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#ffffff10',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  modalBackdrop: {
    flex: 1,
  },
  modalSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 36,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
