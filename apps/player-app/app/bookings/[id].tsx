import React, { useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Linking,
  Modal,
  TextInput,
  Pressable,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ExpoLinking from 'expo-linking';
import { InAppRazorpayModal } from '../../components/bookings/InAppRazorpayModal';
import QRCode from 'react-native-qrcode-svg';
import { Share } from 'react-native';

function formatDisplayPhone(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    const local = digits.slice(2);
    return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  }
  return raw;
}

function formatPassTime(rawDate?: string | Date): string {
  if (!rawDate) return '';
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return '';
  const hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${ampm}`;
}

function copyToClipboardSafe(text: string): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const clip = require('expo-clipboard');
    if (clip?.setStringAsync) {
      return clip.setStringAsync(text).then(() => true);
    }
  } catch {
    // Native ExpoClipboard module unavailable in this build
  }
  return Promise.resolve(false);
}
import {
  BottomSheet,
  Screen,
  Header,
  Text,
  Card,
  Button,
  StatusBadge,
  MoneyText,
  TactilePressable,
  MOTION,
  ALL_SUPPORTED_ORIENTATIONS,
  useResponsiveLayout,
  useTheme,
  useQuery,
  useQueryClient,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import {
  Calendar,
  Clock,
  User,
  Users,
  CheckCircle2,
  Share2,
  Navigation,
  Plus,
  Trash2,
  Package,
  ShieldCheck,
  Copy,
  Maximize2,
  Check,
  X,
  MessageCircle,
  Phone,
  Star,
} from 'lucide-react-native';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const APP_ICON = require('../../assets/icon.png');

export default function BookingPassScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { isTablet, horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const queryClient = useQueryClient();

  const [cancelling, setCancelling] = useState(false);
  const [rosterModalVisible, setRosterModalVisible] = useState(false);
  const [savingRoster, setSavingRoster] = useState(false);
  const [modalTeamName, setModalTeamName] = useState('');
  const [modalPlayers, setModalPlayers] = useState<
    Array<{ name: string; phone?: string; role?: string }>
  >([]);

  // QR Modal and Copy State
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [resumingPayment, setResumingPayment] = useState(false);
  const [inAppCheckoutUrl, setInAppCheckoutUrl] = useState<string | null>(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [cancellingPending, setCancellingPending] = useState(false);

  // Post-Match Review State
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [isEditingReview, setIsEditingReview] = useState<boolean>(false);
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);

  // 1. Fetch live booking details
  const {
    data: booking,
    isLoading: bookingLoading,
    error: bookingError,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['booking-detail', id],
    queryFn: async () => {
      return mobileApi.get<any>(`/bookings/${id}`);
    },
    enabled: !!id,
    staleTime: 15 * 1000,
  });

  const isConfirmed = booking?.status === 'CONFIRMED';
  const isCompleted = booking?.status === 'COMPLETED';
  const isCheckedIn = booking?.status === 'CHECKED_IN';
  const bookingHasEnded = booking?.endTime
    ? new Date(booking.endTime).getTime() <= Date.now()
    : false;
  const isReviewEligible = Boolean(
    id && (isCompleted || isCheckedIn || (isConfirmed && bookingHasEnded)),
  );
  const isPendingPayment = booking?.status === 'PENDING_PAYMENT';
  const isCancelledOrExpired = booking?.status === 'CANCELLED' || booking?.status === 'EXPIRED';
  const isPassAvailable = isConfirmed || isCompleted || isCheckedIn;

  const { data: myReviewsData, refetch: refetchMyReviews } = useQuery({
    queryKey: ['my-reviews'],
    queryFn: async () =>
      mobileApi.get<
        Array<{
          id: string;
          bookingId: string;
          venueId: string;
          rating: number;
          comment?: string;
          reply?: string;
          createdAt: string;
        }>
      >('/users/me/reviews'),
    enabled: isReviewEligible,
    staleTime: 60 * 1000,
  });

  const existingReview = useMemo(
    () => (myReviewsData || []).find(r => r.bookingId === String(id)),
    [myReviewsData, id],
  );
  const canEditExistingReview = Boolean(
    existingReview &&
    Date.now() - new Date(existingReview.createdAt).getTime() <= 24 * 60 * 60 * 1000,
  );

  const handleSubmitReview = async () => {
    if (!id) return;
    if (reviewRating < 1 || reviewRating > 5) {
      Alert.alert('Select Rating', 'Please tap 1 to 5 stars before submitting.');
      return;
    }
    setSubmittingReview(true);
    haptic.selection();
    try {
      const payload = {
        rating: reviewRating,
        comment: reviewComment.trim() || undefined,
      };
      if (existingReview) {
        await mobileApi.patch(`/bookings/${id}/reviews`, payload);
      } else {
        await mobileApi.post(`/bookings/${id}/reviews`, payload);
      }
      haptic.success();
      setIsEditingReview(false);
      await refetchMyReviews();
      queryClient.invalidateQueries({ queryKey: ['venue-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['venue-detail'] });
      Alert.alert(
        existingReview ? 'Review Updated' : 'Thank You!',
        existingReview
          ? 'Your venue review has been updated.'
          : 'Your verified player review has been published.',
      );
    } catch (err: any) {
      haptic.error();
      Alert.alert('Review Error', err?.message || 'Unable to submit review right now.');
    } finally {
      setSubmittingReview(false);
    }
  };

  // Fetch live payment & refund status when pending, expired, or cancelled
  const { data: livePaymentStatus, refetch: refetchPaymentStatus } = useQuery({
    queryKey: ['booking-payment-status', id],
    queryFn: async () => {
      return mobileApi.get<{
        status: string;
        isConfirmed: boolean;
        holdActive?: boolean;
        holdExpiresAt?: string;
        checkoutToken?: string;
        refund?: {
          id: string;
          status: string;
          amountPaise: number;
          arn?: string;
          reason?: string;
        };
      }>(`/bookings/${id}/payment-status?refresh=true`);
    },
    enabled: !!id && (isPendingPayment || isCancelledOrExpired),
    staleTime: 10 * 1000,
  });

  const handleResumePendingPayment = async () => {
    if (!id) return;
    setResumingPayment(true);
    haptic.selection();
    try {
      const statusRes = await mobileApi.get<{
        status: string;
        isConfirmed?: boolean;
        checkoutToken?: string;
        holdActive?: boolean;
      }>(`/bookings/${id}/payment-status?refresh=true`);

      if (statusRes.isConfirmed || statusRes.status === 'CONFIRMED') {
        haptic.success();
        queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
        await refetch();
        Alert.alert('Payment Confirmed!', 'Your match pass is now active.');
        return;
      }

      if (!statusRes.holdActive) {
        await refetch();
        Alert.alert(
          'Hold Expired',
          'Your 10-minute slot hold has expired. Please select a slot again.',
        );
        return;
      }

      const apiBase = (
        process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1'
      ).replace(/\/+$/, '');
      const redirectUrl = ExpoLinking.createURL(`bookings/${id}`);
      const tokenQuery = statusRes.checkoutToken
        ? `&token=${encodeURIComponent(statusRes.checkoutToken)}`
        : '';
      const checkoutUrl = `${apiBase}/bookings/${id}/checkout-page?redirectUrl=${encodeURIComponent(redirectUrl)}${tokenQuery}`;

      setInAppCheckoutUrl(checkoutUrl);
    } catch (err: any) {
      haptic.error();
      Alert.alert('Payment Error', err?.message || 'Unable to resume payment.');
    } finally {
      setResumingPayment(false);
    }
  };

  const handleVerifyPaymentNow = async () => {
    if (!id) return;
    setVerifyingPayment(true);
    try {
      const res = await refetchPaymentStatus();
      await refetch();
      if (res.data?.isConfirmed || res.data?.status === 'CONFIRMED') {
        haptic.success();
        Alert.alert('Confirmed', 'Your payment cleared and booking is confirmed!');
      } else {
        Alert.alert('Status Checked', `Current status: ${res.data?.status || booking?.status}`);
      }
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleReleasePendingHold = async () => {
    if (!id) return;
    setCancellingPending(true);
    try {
      const res = await mobileApi.post<{ outcome: string; message: string }>(
        `/bookings/${id}/cancel-pending`,
        { reason: 'USER_CANCELLED_DETAIL_SCREEN' },
      );
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
      Alert.alert('Checkout Update', res.message || 'Slot hold released.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not cancel pending checkout.');
    } finally {
      setCancellingPending(false);
    }
  };

  // 2. Fetch live QR Token for check-in
  const { data: qrData } = useQuery({
    queryKey: ['booking-qr', id],
    queryFn: async () => {
      return mobileApi.get<{
        token?: string;
        qrString?: string;
        payload?: {
          bookingId: string;
          bookingCode: string;
          exp: number;
          sig: string;
        };
      }>(`/bookings/${id}/qr`);
    },
    enabled: !!id && isPassAvailable,
    staleTime: 5 * 60 * 1000,
  });

  // Real, cryptographically verifiable QR payload or reliable offline pass payload
  const qrValue = useMemo(() => {
    if (qrData?.qrString) return qrData.qrString;
    if (qrData?.token) return qrData.token;
    if (qrData?.payload) return JSON.stringify(qrData.payload);
    if (!booking) return 'TURFHUB_MATCH_PASS';
    return JSON.stringify({
      bookingId: booking.id || booking._id || id,
      bookingCode: booking.bookingCode,
      groundName: booking.groundName,
      venueName: booking.venueName,
      sport: booking.sport,
      startTime: booking.startTime,
      type: 'TURFHUB_PASS',
    });
  }, [qrData, booking, id]);

  const handleCopyCode = async () => {
    if (!booking?.bookingCode) return;
    haptic.selection();
    const copied = await copyToClipboardSafe(booking.bookingCode);
    if (copied) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } else {
      await Share.share({ message: booking.bookingCode }).catch(() => {
        Alert.alert('Booking Code', booking.bookingCode);
      });
    }
  };

  // Computed breakdown numbers ensuring mathematical consistency:
  // Court Slot Fee + Add-ons Subtotal - Coupon Discount = Total Amount Paid
  const addOnsTotalPaise = useMemo(() => {
    return (booking?.addOns || []).reduce(
      (sum: number, a: { pricePaise?: number; quantity?: number }) =>
        sum + (a.pricePaise || 0) * (a.quantity || 1),
      0,
    );
  }, [booking?.addOns]);

  const couponDiscountPaise = booking?.pricing?.discountPaise || 0;

  const courtSlotFeePaise = useMemo(() => {
    if (!booking) return 0;
    if (
      booking.pricing?.subtotalPaise &&
      addOnsTotalPaise > 0 &&
      booking.pricing.subtotalPaise + addOnsTotalPaise === booking.totalPaise
    ) {
      return booking.pricing.subtotalPaise;
    }
    return Math.max(0, (booking.totalPaise || 0) + couponDiscountPaise - addOnsTotalPaise);
  }, [booking, couponDiscountPaise, addOnsTotalPaise]);

  const formattedPaymentMode = useMemo(() => {
    if (!booking) return 'Online';
    const mode = booking.paymentMethod || booking.payment?.method;
    if (!mode) return booking.gateway === 'MOCK' ? 'Instant Test Sandbox' : 'UPI / Online';
    const lower = mode.toLowerCase();
    if (lower === 'upi') return 'UPI (Instant)';
    if (lower === 'card') return 'Credit / Debit Card';
    if (lower === 'netbanking') return 'Net Banking';
    if (lower === 'wallet') return 'Digital Wallet';
    return mode.toUpperCase();
  }, [booking]);

  // 3. Fetch refund preview if eligible for cancellation
  const {
    data: refundPreview,
    isError: refundPreviewError,
    refetch: refetchRefundPreview,
  } = useQuery({
    queryKey: ['booking-refund-preview', id],
    queryFn: async () => {
      return mobileApi.get<{
        refundable: boolean;
        refundPaise: number;
        retainedPaise: number;
        refundPercent: number;
      }>(`/bookings/${id}/refund-preview`);
    },
    enabled: !!id && isConfirmed,
    staleTime: 60 * 1000,
  });

  // WhatsApp Share Invite
  const handleShareMatch = async () => {
    if (!booking) return;
    haptic.selection();

    const dateStr = new Date(booking.startTime).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const startTimeStr = new Date(booking.startTime).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const endTimeStr = new Date(booking.endTime).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const inviteText =
      `⚽ Match Invite via Turf Host! 🏏\n\n` +
      `🏟️ Venue: ${booking.venueName}\n` +
      `⛳ Pitch: ${booking.groundName} (${booking.sport})\n` +
      `📅 Date: ${dateStr}\n` +
      `⏰ Time: ${startTimeStr} - ${endTimeStr}\n` +
      `🎟️ Match Pass Code: #${booking.bookingCode}\n\n` +
      `Be there on time! ⚡`;

    const whatsappUrl = `whatsapp://send?text=${encodeURIComponent(inviteText)}`;
    const webWhatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(inviteText)}`;

    try {
      const supported = await Linking.canOpenURL(whatsappUrl);
      if (supported) {
        await Linking.openURL(whatsappUrl);
      } else {
        await Linking.openURL(webWhatsappUrl);
      }
    } catch {
      Alert.alert('Share Match', inviteText);
    }
  };

  // Dispatch match pass directly to WhatsApp
  const handleSendWhatsAppPass = async () => {
    if (!id) return;
    setSendingWhatsApp(true);
    haptic.selection();
    try {
      await mobileApi.post<{ success: boolean; message: string }>(`/bookings/${id}/send-whatsapp`);
      haptic.success();
      Alert.alert(
        'Match Pass Sent to WhatsApp! 📲',
        `Your scannable QR ticket and match pass for #${booking?.bookingCode || id} have been dispatched to your registered WhatsApp number (${booking?.customer?.phone || 'registered phone'}).`,
        [
          { text: 'OK', style: 'default' },
          {
            text: 'Open in WhatsApp',
            style: 'default',
            onPress: () => handleShareMatch(),
          },
        ],
      );
    } catch (err: any) {
      haptic.error();
      Alert.alert(
        'WhatsApp Delivery',
        err?.message ||
          'Could not send WhatsApp pass. Please ensure your WhatsApp consent is active in Settings.',
      );
    } finally {
      setSendingWhatsApp(false);
    }
  };

  // Open Google Maps
  const handleOpenDirections = () => {
    if (!booking) return;
    haptic.selection();
    const query = encodeURIComponent(`${booking.venueName} ${booking.groundName}`);
    Linking.openURL(`https://maps.google.com/?q=${query}`).catch(() => {});
  };

  // Manage Squad Roster
  const openRosterModal = () => {
    haptic.selection();
    setModalTeamName(booking?.teamName || '');
    setModalPlayers(
      booking?.players && booking.players.length > 0
        ? [...booking.players]
        : [{ name: booking?.customer?.name || 'Player 1', role: 'Captain' }],
    );
    setRosterModalVisible(true);
  };

  const handleSaveRoster = async () => {
    if (!id) return;
    setSavingRoster(true);
    try {
      const validPlayers = modalPlayers
        .filter(p => p.name && p.name.trim().length > 0)
        .map(p => ({
          name: p.name.trim(),
          phone: p.phone?.trim() || undefined,
          role: p.role || 'Player',
        }));

      await mobileApi.patch(`/bookings/${id}/players`, {
        teamName: modalTeamName.trim() || undefined,
        players: validPlayers,
      });

      haptic.success();
      queryClient.invalidateQueries({ queryKey: ['booking-detail', id] });
      refetch();
      setRosterModalVisible(false);
      Alert.alert('Roster Updated', 'Squad details updated successfully on your Match Pass.');
    } catch (err: any) {
      haptic.error();
      Alert.alert('Update Failed', err?.message || 'Could not update squad roster.');
    } finally {
      setSavingRoster(false);
    }
  };

  const handleCancelBooking = () => {
    if (!booking) return;

    const refundAmountFormatted = refundPreview?.refundPaise
      ? `₹${(refundPreview.refundPaise / 100).toFixed(2)}`
      : '₹0';

    Alert.alert(
      'Cancel Match Booking',
      `Are you sure you want to cancel this booking? Expected refund: ${refundAmountFormatted}. This action cannot be undone.`,
      [
        { text: 'Keep Match', style: 'cancel' },
        {
          text: 'Confirm Cancellation',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            haptic.warning();
            try {
              await mobileApi.post(`/bookings/${id}/cancel`, {
                expectedRefundPaise: refundPreview?.refundPaise || 0,
                reason: 'Cancelled by player via app',
              });
              queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
              queryClient.invalidateQueries({ queryKey: ['active-booking'] });
              haptic.success();
              refetch();
              Alert.alert(
                'Booking Cancelled',
                'Your slot has been cancelled. Refund will be credited as per policy.',
              );
            } catch (err: any) {
              haptic.error();
              Alert.alert(
                'Cancellation Failed',
                err?.message || 'Could not cancel booking. Please try again.',
              );
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  if (bookingLoading) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Match Pass" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
            Loading booking pass...
          </Text>
        </View>
      </Screen>
    );
  }

  if (bookingError || !booking) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Match Pass" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <Text variant="title3">Booking Not Found</Text>
          <Text
            variant="caption"
            color={colors.mutedForeground}
            style={{ marginTop: 4, textAlign: 'center' }}
          >
            We could not find the requested booking record.
          </Text>
          <Button
            title="Back to Bookings"
            variant="outline"
            style={{ marginTop: 16 }}
            onPress={() => router.back()}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <Header
        title={`Pass #${booking.bookingCode}`}
        maxWidth={readableMaxWidth}
        onBack={() => router.back()}
      />
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: readableMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              haptic.light();
              refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Match Pass Ticket */}
        <Card style={styles.passCard}>
          <View style={styles.statusRow}>
            <StatusBadge status={booking.status} />
            <Text variant="caption" color={colors.mutedForeground} style={{ fontWeight: '700' }}>
              Ref: {booking.bookingCode}
            </Text>
          </View>

          <View style={styles.titleVenueRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="title1" style={styles.courtName}>
                {booking.groundName}
              </Text>
              <Text variant="subheadline" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                {booking.venueName}
              </Text>
            </View>
            {booking.sport ? (
              <View style={[styles.sportBadge, { backgroundColor: `${colors.primary}18` }]}>
                <Text variant="caption" color={colors.primary} style={styles.sportBadgeText}>
                  {booking.sport}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* QR Check-in Box */}
          {isPassAvailable ? (
            <View style={styles.qrContainer}>
            <View
              style={[
                styles.qrPlaceholder,
                { backgroundColor: colors.muted, borderColor: colors.border },
              ]}
            >
              {booking.checkedInAt ? (
                <View style={{ alignItems: 'center', paddingVertical: 16 }}>
                  <CheckCircle2 size={64} color="#166534" />
                  <Text variant="bodyBold" style={{ marginTop: 8, color: '#166534' }}>
                    Checked In Successfully
                  </Text>
                  <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
                    {new Date(booking.checkedInAt).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
              ) : (
                <>
                  {/* Real Scannable SVG QR Code with centered branding */}
                  <TouchableOpacity
                    activeOpacity={0.88}
                    onPress={() => {
                      haptic.selection();
                      setQrModalVisible(true);
                    }}
                    style={styles.qrBoxTouchable}
                  >
                    <View style={styles.qrWhiteCanvas}>
                      <QRCode
                        value={qrValue}
                        size={isTablet ? 196 : 156}
                        color="#000000"
                        backgroundColor="#FFFFFF"
                        logo={APP_ICON}
                        logoSize={isTablet ? 40 : 32}
                        logoBackgroundColor="#FFFFFF"
                        logoBorderRadius={8}
                        quietZone={8}
                        ecl="M"
                      />
                    </View>
                    <View style={styles.tapToEnlargeRow}>
                      <Maximize2 size={12} color={colors.mutedForeground} />
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={styles.tapToEnlargeText}
                      >
                        Tap to enlarge QR
                      </Text>
                    </View>
                  </TouchableOpacity>

                  {/* Booking Code with Quick Copy */}
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={handleCopyCode}
                    style={[
                      styles.codeBadgeRow,
                      {
                        backgroundColor: `${colors.primary}18`,
                        borderColor: `${colors.primary}44`,
                      },
                    ]}
                  >
                    <Text variant="caption" style={styles.qrHint} color={colors.primary}>
                      #{booking.bookingCode}
                    </Text>
                    {copiedCode ? (
                      <Check size={14} color={colors.primary} style={{ marginLeft: 6 }} />
                    ) : (
                      <Copy size={13} color={colors.primary} style={{ marginLeft: 6 }} />
                    )}
                  </TouchableOpacity>

                  <Text
                    variant="caption"
                    color={colors.mutedForeground}
                    style={{ fontSize: 11, marginTop: 4, textAlign: 'center' }}
                  >
                    {copiedCode
                      ? '✓ Code copied to clipboard!'
                      : `Show this QR or code #${booking.bookingCode} upon arrival`}
                  </Text>
                </>
              )}
            </View>
          </View>
          ) : (
            <View
              style={[
                styles.qrPlaceholder,
                { backgroundColor: colors.muted, borderColor: colors.border, marginTop: 12 },
              ]}
            >
              <Text variant="bodyBold" color={colors.foreground} style={{ textAlign: 'center' }}>
                {isPendingPayment
                  ? 'Complete payment to unlock your QR entry pass'
                  : 'Entry pass is no longer active'}
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ marginTop: 4, textAlign: 'center' }}
              >
                {isPendingPayment
                  ? 'Your slot is temporarily held while awaiting payment confirmation.'
                  : `Booking #${booking.bookingCode} is ${String(booking.status || '').toLowerCase()}.`}
              </Text>
            </View>
          )}

          {/* Linked Live Match Watch CTA */}
          {booking.linkedMatch?.matchId && (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                haptic.light();
                router.push(`/matches/${encodeURIComponent(booking.linkedMatch.matchId)}` as any);
              }}
              style={{
                backgroundColor: '#0F172A',
                borderRadius: 14,
                padding: 14,
                marginBottom: 14,
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <View>
                <Text style={{ color: '#6EE7B7', fontSize: 11, fontWeight: '800' }}>
                  ●{' '}
                  {booking.linkedMatch.status === 'LIVE'
                    ? 'MATCH LIVE NOW'
                    : booking.linkedMatch.status}
                </Text>
                <Text style={{ color: '#FFFFFF', fontWeight: '800', marginTop: 2 }}>
                  Watch live {booking.linkedMatch.sport} scorecard
                </Text>
              </View>
              <Text style={{ color: '#6EE7B7', fontWeight: '800' }}>Watch live →</Text>
            </TouchableOpacity>
          )}

          {/* Quick Action Buttons */}
          <View style={styles.actionsSection}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleSendWhatsAppPass}
              disabled={sendingWhatsApp}
              style={[
                styles.primaryActionBtn,
                { backgroundColor: '#25D36618', borderColor: '#25D36655' },
              ]}
            >
              {sendingWhatsApp ? (
                <ActivityIndicator size="small" color="#16A34A" />
              ) : (
                <MessageCircle size={17} color="#16A34A" />
              )}
              <Text variant="subheadline" color="#16A34A" style={styles.primaryActionBtnText}>
                {sendingWhatsApp ? 'Sending Match Pass...' : 'Send Pass to WhatsApp'}
              </Text>
            </TouchableOpacity>

            <View style={styles.secondaryActionsRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleShareMatch}
                style={[
                  styles.secondaryActionBtn,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <Share2 size={15} color={colors.foreground} />
                <Text
                  variant="caption"
                  color={colors.foreground}
                  style={styles.secondaryActionBtnText}
                >
                  Share Invite
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleOpenDirections}
                style={[
                  styles.secondaryActionBtn,
                  { backgroundColor: `${colors.primary}15`, borderColor: `${colors.primary}45` },
                ]}
              >
                <Navigation size={15} color={colors.primary} />
                <Text
                  variant="caption"
                  color={colors.primary}
                  style={styles.secondaryActionBtnText}
                >
                  Directions
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.detailsGrid}>
            <View style={styles.detailsRow}>
              <View
                style={[
                  styles.detailTile,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <View style={styles.iconLabel}>
                  <Calendar size={13} color={colors.primary} />
                  <Text variant="caption" color={colors.mutedForeground}>
                    Date
                  </Text>
                </View>
                <Text variant="bodyBold" style={styles.detailVal}>
                  {new Date(booking.startTime).toLocaleDateString('en-IN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </Text>
              </View>

              <View
                style={[
                  styles.detailTile,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <View style={styles.iconLabel}>
                  <Clock size={13} color={colors.primary} />
                  <Text variant="caption" color={colors.mutedForeground}>
                    Slot Time
                  </Text>
                </View>
                <Text variant="bodyBold" style={styles.detailVal}>
                  {formatPassTime(booking.startTime)} – {formatPassTime(booking.endTime)}
                </Text>
              </View>
            </View>

            <View style={styles.detailsRow}>
              <View
                style={[
                  styles.detailTile,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <View style={styles.iconLabel}>
                  <User size={13} color={colors.primary} />
                  <Text variant="caption" color={colors.mutedForeground}>
                    Host Player
                  </Text>
                </View>
                <Text variant="bodyBold" style={styles.detailVal} numberOfLines={1}>
                  {booking.customer?.name || 'Registered Player'}
                </Text>
                {booking.customer?.phone ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                    <Phone size={11} color={colors.mutedForeground} />
                    <Text
                      variant="caption"
                      color={colors.mutedForeground}
                      style={{ marginLeft: 4 }}
                      numberOfLines={1}
                    >
                      {formatDisplayPhone(booking.customer.phone)}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View
                style={[
                  styles.detailTile,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <View style={styles.iconLabel}>
                  <CheckCircle2 size={13} color={colors.primary} />
                  <Text variant="caption" color={colors.mutedForeground}>
                    Total Paid
                  </Text>
                </View>
                <MoneyText
                  paise={booking.totalPaise}
                  variant="title3"
                  color={colors.primary}
                  style={{ fontWeight: '800', marginTop: 2 }}
                />
              </View>
            </View>
          </View>
        </Card>

        {/* Add-on Amenities Card */}
        {booking.addOns && booking.addOns.length > 0 && (
          <Card style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderLeft}>
                <Package size={18} color={colors.primary} />
                <Text variant="title3" style={styles.cardHeaderTitle}>
                  Add-on Amenities & Gear
                </Text>
              </View>
            </View>
            {booking.addOns.map((addon: any, idx: number) => {
              const isLast = idx === booking.addOns.length - 1;
              return (
                <View
                  key={idx}
                  style={[
                    styles.addonItemRow,
                    { borderBottomColor: colors.border, borderBottomWidth: isLast ? 0 : 1 },
                  ]}
                >
                  <Text variant="body" color={colors.foreground} style={{ fontWeight: '600' }}>
                    {addon.quantity}x {addon.name}
                  </Text>
                  <MoneyText
                    paise={addon.pricePaise * addon.quantity}
                    variant="bodyBold"
                    color={colors.primary}
                  />
                </View>
              );
            })}
          </Card>
        )}

        {/* Payment & Transaction Details Card */}
        <Card style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <ShieldCheck size={18} color={isPassAvailable ? '#10B981' : colors.primary} />
              <Text variant="title3" style={styles.cardHeaderTitle} numberOfLines={1}>
                Payment &amp; Billing Details
              </Text>
            </View>
            {isPassAvailable && (
              <View
                style={[
                  styles.paidBadge,
                  { backgroundColor: '#10B98118', borderColor: '#10B98155' },
                ]}
              >
                <CheckCircle2 size={11} color="#10B981" />
                <Text variant="caption" color="#10B981" style={styles.paidBadgeText}>
                  PAID
                </Text>
              </View>
            )}
          </View>

          <View style={styles.billBreakdown}>
            <View style={styles.billRow}>
              <Text variant="body" color={colors.mutedForeground}>
                Payment Mode
              </Text>
              <Text variant="bodyBold" color={colors.foreground}>
                {formattedPaymentMode}
              </Text>
            </View>

            <View style={styles.billRow}>
              <Text variant="body" color={colors.mutedForeground}>
                Court Slot Fee
              </Text>
              <MoneyText paise={courtSlotFeePaise} variant="bodyBold" color={colors.foreground} />
            </View>

            {couponDiscountPaise > 0 ? (
              <View style={styles.billRow}>
                <Text variant="body" color="#10B981">
                  Coupon Discount
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text variant="bodyBold" color="#10B981">
                    -{' '}
                  </Text>
                  <MoneyText paise={couponDiscountPaise} variant="bodyBold" color="#10B981" />
                </View>
              </View>
            ) : null}

            {addOnsTotalPaise > 0 ? (
              <View style={styles.billRow}>
                <Text variant="body" color={colors.mutedForeground}>
                  Add-ons Subtotal
                </Text>
                <MoneyText paise={addOnsTotalPaise} variant="bodyBold" color={colors.foreground} />
              </View>
            ) : null}

            <View style={[styles.divider, { backgroundColor: colors.border, marginVertical: 8 }]} />

            <View style={[styles.billRow, { marginBottom: 2 }]}>
              <Text variant="title3" color={colors.foreground} style={{ fontWeight: '800' }}>
                Total Amount Paid
              </Text>
              <MoneyText
                paise={booking.totalPaise}
                variant="title2"
                color="#10B981"
                style={{ fontWeight: '800' }}
              />
            </View>

            {booking.gatewayOrderId ? (
              <View style={[styles.billRow, { marginTop: 4 }]}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Order Reference
                </Text>
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={[styles.monoIdText, { flexShrink: 1, marginLeft: 12, textAlign: 'right' }]}
                  numberOfLines={1}
                >
                  {booking.gatewayOrderId}
                </Text>
              </View>
            ) : null}

            {booking.payment?.paymentId ? (
              <View style={[styles.billRow, { marginTop: 2 }]}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Transaction ID
                </Text>
                <Text
                  variant="caption"
                  color={colors.mutedForeground}
                  style={[styles.monoIdText, { flexShrink: 1, marginLeft: 12, textAlign: 'right' }]}
                  numberOfLines={1}
                >
                  {booking.payment.paymentId}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>

        {/* Squad & Player Roster Card */}
        <Card style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <Users size={18} color={colors.primary} />
              <Text variant="title3" style={styles.cardHeaderTitle} numberOfLines={1}>
                {booking.teamName ? `${booking.teamName} Roster` : 'Squad Roster'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={openRosterModal}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                MANAGE SQUAD
              </Text>
            </TouchableOpacity>
          </View>

          {booking.players && booking.players.length > 0 ? (
            booking.players.map((p: any, idx: number) => {
              const isLast = idx === booking.players.length - 1;
              return (
                <View
                  key={idx}
                  style={[
                    styles.playerListItem,
                    { borderBottomColor: colors.border, borderBottomWidth: isLast ? 0 : 1 },
                  ]}
                >
                  <View style={[styles.playerNumBadge, { backgroundColor: `${colors.primary}15` }]}>
                    <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                      {idx + 1}
                    </Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text variant="bodyBold" color={colors.foreground}>
                      {p.name}
                    </Text>
                    {p.phone && (
                      <Text variant="caption" color={colors.mutedForeground}>
                        {formatDisplayPhone(p.phone)}
                      </Text>
                    )}
                  </View>
                  <View style={[styles.roleBadge, { backgroundColor: `${colors.primary}20` }]}>
                    <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                      {p.role || 'Player'}
                    </Text>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={{ paddingVertical: 8 }}>
              <Text variant="caption" color={colors.mutedForeground}>
                No squad mates added yet. Tap &quot;Manage Squad&quot; to add teammates.
              </Text>
            </View>
          )}
        </Card>

        {/* Pending Payment Recovery & Resume Section */}
        {isPendingPayment && (
          <Card style={[styles.card, { borderColor: '#F59E0B55', borderWidth: 1 }]}>
            <Text variant="title3" style={[styles.sectionHeader, { color: '#D97706' }]}>
              Payment Pending
            </Text>
            <Text variant="body" color={colors.mutedForeground} style={{ marginBottom: 12 }}>
              Complete payment before your slot hold expires, or verify if your bank transfer
              already completed.
            </Text>
            <View style={{ gap: 10 }}>
              <Button
                title={resumingPayment ? 'Opening Checkout...' : 'Complete Payment Now'}
                variant="primary"
                loading={resumingPayment}
                onPress={handleResumePendingPayment}
              />
              <Button
                title={verifyingPayment ? 'Checking Gateway...' : 'I Already Paid — Verify Status'}
                variant="outline"
                loading={verifyingPayment}
                onPress={handleVerifyPaymentNow}
              />
              <Button
                title={cancellingPending ? 'Releasing Slot...' : 'Cancel & Release Slot Hold'}
                variant="outline"
                loading={cancellingPending}
                style={{ borderColor: '#DC2626' }}
                onPress={handleReleasePendingHold}
              />
            </View>
          </Card>
        )}

        {/* Refund Status Tracking Card */}
        {livePaymentStatus?.refund && (
          <Card style={styles.card}>
            <Text variant="title3" style={styles.sectionHeader}>
              Refund Status
            </Text>
            <View style={styles.billRow}>
              <Text variant="body" color={colors.mutedForeground}>
                Refund Amount
              </Text>
              <MoneyText
                paise={livePaymentStatus.refund.amountPaise}
                variant="bodyBold"
                color="#10B981"
              />
            </View>
            <View style={styles.billRow}>
              <Text variant="body" color={colors.mutedForeground}>
                Current State
              </Text>
              <Text variant="bodyBold" color={colors.foreground}>
                {livePaymentStatus.refund.status}
              </Text>
            </View>
            {livePaymentStatus.refund.arn ? (
              <View style={styles.billRow}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Bank Reference (ARN)
                </Text>
                <Text variant="caption" color={colors.foreground} style={styles.monoIdText}>
                  {livePaymentStatus.refund.arn}
                </Text>
              </View>
            ) : (
              <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
                {livePaymentStatus.refund.status === 'PROCESSED'
                  ? 'Credited to original payment method within 5-7 business days.'
                  : 'Your refund is actively queued and monitored automatically.'}
              </Text>
            )}
          </Card>
        )}

        {/* Post-Match Verified Review Card */}
        {isReviewEligible && (
          <Card style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderLeft}>
                <Star size={18} color="#F59E0B" fill="#F59E0B" />
                <Text variant="title3" style={styles.cardHeaderTitle}>
                  {existingReview && !isEditingReview
                    ? 'Your Verified Review'
                    : 'Rate Your Match Experience'}
                </Text>
              </View>
            </View>

            {existingReview && !isEditingReview ? (
              <View style={{ gap: 8 }}>
                <View style={styles.ratingStarsRow}>
                  {[1, 2, 3, 4, 5].map(starVal => (
                    <Star
                      key={starVal}
                      size={20}
                      color="#F59E0B"
                      fill={existingReview.rating >= starVal ? '#F59E0B' : 'transparent'}
                    />
                  ))}
                  <Text variant="subheadline" style={{ fontWeight: '700', marginLeft: 6 }}>
                    {existingReview.rating}/5
                  </Text>
                </View>

                {existingReview.comment ? (
                  <Text variant="body" color={colors.foreground} style={{ lineHeight: 20 }}>
                    {existingReview.comment}
                  </Text>
                ) : null}

                {existingReview.reply ? (
                  <View
                    style={[
                      styles.reviewReplyBanner,
                      { backgroundColor: colors.muted, borderLeftColor: colors.primary },
                    ]}
                  >
                    <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                      Venue Host Reply
                    </Text>
                    <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                      {existingReview.reply}
                    </Text>
                  </View>
                ) : null}

                {canEditExistingReview && (
                  <Button
                    title="Edit Review"
                    variant="outline"
                    style={{ marginTop: 4 }}
                    onPress={() => {
                      haptic.selection();
                      setReviewRating(existingReview.rating);
                      setReviewComment(existingReview.comment || '');
                      setIsEditingReview(true);
                    }}
                  />
                )}
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <Text variant="caption" color={colors.mutedForeground}>
                  Tap a star to rate pitch condition, lighting, and facilities at{' '}
                  {booking.venueName || 'this venue'}.
                </Text>
                <View style={styles.ratingStarsRow}>
                  {[1, 2, 3, 4, 5].map(starVal => (
                    <TouchableOpacity
                      key={starVal}
                      activeOpacity={0.75}
                      onPress={() => {
                        haptic.selection();
                        setReviewRating(starVal);
                      }}
                      style={styles.starTapTarget}
                    >
                      <Star
                        size={28}
                        color="#F59E0B"
                        fill={reviewRating >= starVal ? '#F59E0B' : 'transparent'}
                      />
                    </TouchableOpacity>
                  ))}
                </View>

                <TextInput
                  style={[
                    styles.reviewInput,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.muted,
                      color: colors.foreground,
                    },
                  ]}
                  placeholder="Share how the turf, lights, and host experience were (optional)..."
                  placeholderTextColor={colors.mutedForeground}
                  multiline
                  numberOfLines={3}
                  value={reviewComment}
                  onChangeText={setReviewComment}
                  textAlignVertical="top"
                />

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {isEditingReview && (
                    <Button
                      title="Cancel"
                      variant="outline"
                      style={{ flex: 1 }}
                      onPress={() => setIsEditingReview(false)}
                    />
                  )}
                  <Button
                    title={
                      submittingReview
                        ? 'Submitting...'
                        : existingReview
                          ? 'Save Changes'
                          : 'Submit Verified Review'
                    }
                    variant="primary"
                    loading={submittingReview}
                    style={{ flex: 1 }}
                    onPress={handleSubmitReview}
                  />
                </View>
              </View>
            )}
          </Card>
        )}

        {/* Cancellation Section */}
        {isConfirmed && (
          <Card style={styles.card}>
            <Text variant="title3" style={styles.sectionHeader}>
              Cancellation & Refund
            </Text>
            {refundPreview ? (
              <View style={styles.policyStrip}>
                <Text variant="body" color={colors.mutedForeground}>
                  {refundPreview.refundable
                    ? `Eligible for ${refundPreview.refundPercent}% refund (₹${(refundPreview.refundPaise / 100).toFixed(2)}) if cancelled now.`
                    : 'Non-refundable: Cancellation cutoff time has passed.'}
                </Text>
                {refundPreview.refundable && (
                  <Button
                    title={cancelling ? 'Cancelling...' : 'Cancel Booking'}
                    variant="outline"
                    loading={cancelling}
                    style={{ marginTop: 12, borderColor: '#DC2626' }}
                    onPress={handleCancelBooking}
                  />
                )}
              </View>
            ) : refundPreviewError ? (
              <View style={styles.policyStrip}>
                <Text variant="caption" color="#DC2626">
                  Could not load refund eligibility right now.
                </Text>
                <Button
                  title="Retry Refund Check"
                  variant="outline"
                  style={{ marginTop: 10 }}
                  onPress={() => void refetchRefundPreview()}
                />
              </View>
            ) : (
              <Text variant="caption" color={colors.mutedForeground}>
                Checking refund eligibility...
              </Text>
            )}
          </Card>
        )}
      </ScrollView>

      {/* Manage Squad Roster Sheet */}
      <BottomSheet visible={rosterModalVisible} onClose={() => setRosterModalVisible(false)}>
        <Text
          variant="title2"
          color={colors.foreground}
          style={{ marginBottom: 12, fontWeight: '700' }}
        >
          Manage Squad Roster
        </Text>

        <TextInput
          style={[styles.modalInput, { borderColor: colors.border, color: colors.foreground }]}
          placeholder="Team Name (e.g. Bangalore Strikers)"
          placeholderTextColor={colors.mutedForeground}
          value={modalTeamName}
          onChangeText={setModalTeamName}
        />

        <ScrollView
          style={{ maxHeight: 280, marginVertical: 8 }}
          keyboardShouldPersistTaps="handled"
        >
          {modalPlayers.map((p, idx) => (
            <View key={idx} style={[styles.modalPlayerRow, { borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <TextInput
                  style={[
                    styles.smallModalInput,
                    { borderColor: colors.border, color: colors.foreground },
                  ]}
                  placeholder={`Player ${idx + 1} Name`}
                  placeholderTextColor={colors.mutedForeground}
                  value={p.name}
                  onChangeText={val => {
                    const copy = [...modalPlayers];
                    copy[idx].name = val;
                    setModalPlayers(copy);
                  }}
                />
                <TextInput
                  style={[
                    styles.smallModalInput,
                    { borderColor: colors.border, color: colors.foreground, marginTop: 4 },
                  ]}
                  placeholder="Phone (optional)"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="phone-pad"
                  value={p.phone || ''}
                  onChangeText={val => {
                    const copy = [...modalPlayers];
                    copy[idx].phone = val;
                    setModalPlayers(copy);
                  }}
                />
              </View>
              {modalPlayers.length > 1 && (
                <TactilePressable
                  onPress={() => setModalPlayers(modalPlayers.filter((_, i) => i !== idx))}
                  hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Trash2 size={18} color="#DC2626" />
                </TactilePressable>
              )}
            </View>
          ))}

          <TactilePressable
            onPress={() => setModalPlayers([...modalPlayers, { name: '', role: 'Player' }])}
            hapticFeedback="selection"
            style={[styles.addPlayerModalBtn, { borderColor: colors.primary }]}
          >
            <Plus size={14} color={colors.primary} />
            <Text
              variant="caption"
              color={colors.primary}
              style={{ marginLeft: 4, fontWeight: '700' }}
            >
              Add Another Player
            </Text>
          </TactilePressable>
        </ScrollView>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Button
            title="Cancel"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => setRosterModalVisible(false)}
          />
          <Button
            title={savingRoster ? 'Saving...' : 'Save Roster'}
            variant="primary"
            loading={savingRoster}
            hapticFeedback={false}
            style={{ flex: 1 }}
            onPress={handleSaveRoster}
          />
        </View>
      </BottomSheet>

      {/* Fullscreen High-Brightness QR Code Modal */}
      <Modal
        visible={qrModalVisible}
        transparent
        animationType="fade"
        supportedOrientations={[...ALL_SUPPORTED_ORIENTATIONS]}
        onRequestClose={() => setQrModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setQrModalVisible(false)}>
          <Pressable
            style={[
              styles.qrModalContent,
              isTablet ? { maxWidth: 440 } : undefined,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={e => e.stopPropagation()}
          >
            <View style={styles.qrModalHeader}>
              <View style={{ flex: 1 }}>
                <Text
                  variant="caption"
                  color={colors.primary}
                  style={{ fontWeight: '700', letterSpacing: 0.5 }}
                >
                  OFFICIAL MATCH PASS
                </Text>
                <Text variant="title2" style={{ marginTop: 2 }}>
                  {booking.groundName}
                </Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  {booking.venueName}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setQrModalVisible(false)}
                style={[styles.modalCloseBtn, { backgroundColor: colors.muted }]}
              >
                <X size={18} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            {/* High-contrast QR Container */}
            <View style={styles.modalQrCanvas}>
              <QRCode
                value={qrValue}
                size={isTablet ? 270 : 230}
                color="#000000"
                backgroundColor="#FFFFFF"
                logo={APP_ICON}
                logoSize={isTablet ? 52 : 46}
                logoBackgroundColor="#FFFFFF"
                logoBorderRadius={10}
                quietZone={12}
                ecl="H"
              />
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleCopyCode}
              style={[
                styles.modalCodeBadge,
                { backgroundColor: `${colors.primary}18`, borderColor: `${colors.primary}44` },
              ]}
            >
              <Text
                variant="title2"
                color={colors.primary}
                style={{ letterSpacing: 1.5, fontWeight: '800' }}
              >
                #{booking.bookingCode}
              </Text>
              {copiedCode ? (
                <Check size={18} color={colors.primary} style={{ marginLeft: 8 }} />
              ) : (
                <Copy size={16} color={colors.primary} style={{ marginLeft: 8 }} />
              )}
            </TouchableOpacity>

            <Text
              variant="caption"
              color={colors.mutedForeground}
              style={{ textAlign: 'center', marginTop: 10 }}
            >
              Hold screen towards the scanner or gate supervisor at {booking.venueName}.
            </Text>

            <Button
              title="Done"
              variant="primary"
              style={{ marginTop: 18, width: '100%' }}
              onPress={() => setQrModalVisible(false)}
            />
          </Pressable>
        </Pressable>
      </Modal>

      <InAppRazorpayModal
        visible={Boolean(inAppCheckoutUrl)}
        bookingId={id ?? null}
        checkoutUrl={inAppCheckoutUrl}
        onConfirmed={async () => {
          setInAppCheckoutUrl(null);
          haptic.success();
          queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
          queryClient.invalidateQueries({ queryKey: ['active-booking'] });
          await refetch();
          Alert.alert('Payment Confirmed!', 'Your match pass is now active.');
        }}
        onDismiss={async () => {
          setInAppCheckoutUrl(null);
          if (id) {
            await mobileApi.get(`/bookings/${id}/payment-status?refresh=true`).catch(() => {});
          }
          await refetch();
          queryClient.invalidateQueries({ queryKey: ['player-bookings'] });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 14, paddingTop: 12, gap: 14, paddingBottom: 48 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  passCard: { padding: 16, borderRadius: 20 },
  card: { padding: 16, borderRadius: 18 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleVenueRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
  },
  courtName: { fontWeight: '800' },
  sportBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    marginTop: 2,
    flexShrink: 0,
  },
  sportBadgeText: {
    fontWeight: '700',
    fontSize: 11,
    letterSpacing: 0.4,
  },
  divider: { height: 1, marginVertical: 14 },
  qrContainer: { alignItems: 'center', marginVertical: 2 },
  qrPlaceholder: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    width: '100%',
  },
  qrHint: { fontWeight: '700', letterSpacing: 0.4 },
  actionsSection: {
    gap: 10,
    marginTop: 14,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  primaryActionBtnText: {
    marginLeft: 8,
    fontWeight: '700',
  },
  secondaryActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryActionBtnText: {
    marginLeft: 6,
    fontWeight: '700',
  },
  detailsGrid: {
    gap: 10,
    marginTop: 14,
  },
  detailsRow: { flexDirection: 'row', gap: 10 },
  detailTile: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
    minWidth: 0,
  },
  detailVal: { fontWeight: '700' },
  iconLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sectionHeader: { marginBottom: 6, fontWeight: '700' },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  cardHeaderTitle: {
    marginLeft: 8,
    fontWeight: '700',
    flexShrink: 1,
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    flexShrink: 0,
  },
  paidBadgeText: {
    marginLeft: 3,
    fontWeight: '800',
    fontSize: 10,
    letterSpacing: 0.5,
  },
  monoIdText: {
    fontWeight: '500',
    fontSize: 11,
    letterSpacing: 0.2,
  },
  policyStrip: { marginTop: 4 },
  addonItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  playerListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  playerNumBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '80%',
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    marginBottom: 8,
  },
  modalPlayerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  smallModalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
  },
  addPlayerModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 8,
    marginTop: 8,
  },
  billBreakdown: {
    gap: 6,
    marginTop: 2,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  qrBoxTouchable: {
    alignItems: 'center',
  },
  qrWhiteCanvas: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  tapToEnlargeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  tapToEnlargeText: {
    fontSize: 11,
    marginLeft: 4,
    fontWeight: '500',
  },
  codeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  qrModalContent: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 10,
  },
  qrModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    width: '100%',
    marginBottom: 18,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalQrCanvas: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  modalCodeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 18,
  },
  ratingStarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  starTapTarget: {
    padding: 4,
  },
  reviewInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    minHeight: 80,
  },
  reviewReplyBanner: {
    padding: 10,
    borderRadius: 10,
    borderLeftWidth: 3,
    marginTop: 4,
  },
});
