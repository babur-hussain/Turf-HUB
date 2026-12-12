import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Image,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Screen,
  Header,
  Text,
  FormattedText,
  Card,
  Button,
  Badge,
  MoneyText,
  useResponsiveLayout,
  useTheme,
  useQuery,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';
import {
  MapPin,
  Star,
  CheckCircle,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Heart,
  MessageSquare,
} from 'lucide-react-native';
import { getTurfImage, getSportEmoji } from '../../../constants/turf-assets';
import { useFavorites } from '../../../hooks/useFavorites';

function extractVenueImages(venue: any): string[] {
  const candidates: string[] = [];
  const pushUrl = (val: unknown) => {
    if (typeof val === 'string' && val.trim().length > 0 && !candidates.includes(val.trim())) {
      candidates.push(val.trim());
    }
  };

  pushUrl(venue?.coverUrl);
  pushUrl(venue?.imageUrl);
  if (Array.isArray(venue?.images)) {
    for (const item of venue.images) {
      pushUrl(typeof item === 'string' ? item : item?.url);
    }
  }
  if (Array.isArray(venue?.photos)) {
    for (const item of venue.photos) {
      pushUrl(typeof item === 'string' ? item : item?.url);
    }
  }
  if (Array.isArray(venue?.media)) {
    for (const item of venue.media) {
      pushUrl(typeof item === 'string' ? item : item?.url);
    }
  }

  if (candidates.length === 0) {
    candidates.push(getTurfImage(venue));
  }
  return candidates;
}

export default function VenueDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width: windowWidth, horizontalPadding } = useResponsiveLayout();
  const venueMaxWidth = Math.min(windowWidth, 880);
  const [heroWidth, setHeroWidth] = useState(0);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const heroScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const thumbScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [reviewsLimit, setReviewsLimit] = useState(5);
  const { isFavorite, toggleFavorite } = useFavorites();

  const {
    data: venue,
    isLoading: venueLoading,
    error: venueError,
  } = useQuery({
    queryKey: ['venue-detail', id],
    queryFn: async () => {
      return mobileApi.get<any>(`/venues/${id}`);
    },
    staleTime: 60 * 1000,
  });

  const venueId = venue?._id || venue?.id || id;
  const resolvedVenueObjectId = venue?._id || venue?.id;

  const { data: reviewsResponse, isLoading: reviewsLoading } = useQuery({
    queryKey: ['venue-reviews', resolvedVenueObjectId, reviewsLimit],
    queryFn: async () => {
      return mobileApi.get<{
        data: Array<{
          id: string;
          authorName: string;
          rating: number;
          comment?: string;
          reply?: string;
          createdAt: string;
        }>;
        meta: {
          total: number;
          averageRating: number;
          ratingDistribution: Record<number, number>;
        };
      }>(`/venues/${resolvedVenueObjectId}/reviews?page=1&limit=${reviewsLimit}`);
    },
    enabled: Boolean(resolvedVenueObjectId),
    staleTime: 60 * 1000,
  });

  const reviewsList = reviewsResponse?.data || [];
  const reviewsMeta = reviewsResponse?.meta;

  const { data: venueLiveMatchesData } = useQuery({
    queryKey: ['venue-live-matches', venueId],
    queryFn: async () => {
      if (!venueId) return { data: [] };
      return mobileApi.get<{ data: any[] }>(`/venues/${venueId}/matches?status=LIVE`);
    },
    enabled: !!venueId,
    staleTime: 10 * 1000,
  });
  const venueLiveMatches = venueLiveMatchesData?.data || [];

  const galleryImages = useMemo(() => extractVenueImages(venue), [venue]);
  const slideWidth =
    heroWidth > 0 ? heroWidth : Math.max(venueMaxWidth - horizontalPadding * 2, 280);
  const heroHeight = Math.min(Math.max(Math.round(slideWidth * 0.48), 220), 380);

  useEffect(() => {
    setActivePhotoIndex(0);
    heroScrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [id]);

  const handleSelectPhoto = (idx: number, fromSwipe = false) => {
    const clamped = Math.max(0, Math.min(idx, galleryImages.length - 1));
    if (clamped !== activePhotoIndex) {
      haptic.selection();
      setActivePhotoIndex(clamped);
    }
    if (!fromSwipe) {
      heroScrollRef.current?.scrollTo({ x: clamped * slideWidth, animated: true });
    }
    thumbScrollRef.current?.scrollTo({
      x: Math.max(0, clamped * 82 - slideWidth / 2 + 36),
      animated: true,
    });
  };

  const handleHeroMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (slideWidth <= 0) return;
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIdx = Math.round(offsetX / slideWidth);
    handleSelectPhoto(nextIdx, true);
  };

  const handleGoToSlotSelection = () => {
    haptic.selection();
    router.push({
      pathname: '/venues/[id]/slots',
      params: {
        id: String(id || venueId),
        venueId: String(venueId || id),
        venueName: venue?.name || '',
      },
    } as any);
  };

  if (venueLoading) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Venue Details" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 10 }}>
            Loading venue information...
          </Text>
        </View>
      </Screen>
    );
  }

  if (venueError || !venue) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Venue Details" onBack={() => router.back()} />
        <View style={styles.centerContainer}>
          <Text variant="title3">Venue Not Available</Text>
          <Text
            variant="caption"
            color={colors.mutedForeground}
            style={{ marginTop: 4, textAlign: 'center' }}
          >
            This venue could not be found or is currently inactive.
          </Text>
          <Button
            title="Back to Venues"
            variant="outline"
            style={{ marginTop: 16 }}
            onPress={() => router.back()}
          />
        </View>
      </Screen>
    );
  }

  const ratingCount = reviewsMeta?.total ?? venue.rating?.count ?? 0;
  const rawAvg =
    reviewsMeta && reviewsMeta.total > 0 ? reviewsMeta.averageRating : venue.rating?.avg;
  const ratingScore = rawAvg ? Number(rawAvg).toFixed(1) : 'New';
  const isVenueSaved = isFavorite(resolvedVenueObjectId || venueId);
  const startingPricePaise: number | undefined =
    venue.pricing?.fromPricePaise ??
    venue.pricing?.priceRange?.minPaise ??
    venue.startingPricePaise ??
    venue.minPricePaise ??
    venue.basePricePaise;
  const cancellationPolicyText: string | undefined =
    typeof venue.cancellationPolicy === 'string' && venue.cancellationPolicy.trim().length > 0
      ? venue.cancellationPolicy.trim()
      : venue.cancellationPolicy?.summary;
  const amenities: string[] = Array.isArray(venue.amenities) ? venue.amenities : [];
  const rules: string[] = Array.isArray(venue.rules) ? venue.rules : [];

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title={venue.name}
        maxWidth={880}
        onBack={() => router.back()}
        rightAction={
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isVenueSaved ? 'Remove from favorites' : 'Save venue'}
            activeOpacity={0.8}
            onPress={() => toggleFavorite(resolvedVenueObjectId || venueId)}
            style={[
              styles.headerFavBtn,
              {
                backgroundColor: isVenueSaved ? '#EF444418' : colors.muted,
                borderColor: isVenueSaved ? '#EF444455' : colors.border,
              },
            ]}
          >
            <Heart
              size={18}
              color={isVenueSaved ? '#EF4444' : colors.foreground}
              fill={isVenueSaved ? '#EF4444' : 'transparent'}
            />
          </TouchableOpacity>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: 880,
            width: '100%',
            alignSelf: 'center',
            paddingBottom: Math.max(insets.bottom, 16) + 96,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Hero Cover & Swipeable Image Gallery */}
        <View
          style={[styles.heroWrapper, { height: heroHeight }]}
          onLayout={e => {
            const measured = Math.round(e.nativeEvent.layout.width);
            if (measured > 0 && measured !== heroWidth) {
              setHeroWidth(measured);
            }
          }}
        >
          <ScrollView
            ref={heroScrollRef}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            bounces={galleryImages.length > 1}
            scrollEnabled={galleryImages.length > 1}
            decelerationRate="fast"
            scrollEventThrottle={16}
            onMomentumScrollEnd={handleHeroMomentumEnd}
            style={styles.heroCarousel}
          >
            {galleryImages.map((imgUri, idx) => (
              <Image
                key={`hero-${imgUri}-${idx}`}
                source={{ uri: imgUri }}
                style={[styles.heroImage, { width: slideWidth }]}
                resizeMode="cover"
              />
            ))}
          </ScrollView>

          <View style={styles.heroOverlayTop} pointerEvents="none">
            <View style={styles.sportBadge}>
              <Text style={styles.sportBadgeText}>{getSportEmoji(venue.sports?.[0])}</Text>
            </View>
            <View style={styles.ratingBadge}>
              <Star size={12} color="#F59E0B" fill="#F59E0B" />
              <Text style={styles.ratingBadgeText}>{ratingScore}</Text>
              <Text style={styles.ratingCountText}>
                ({ratingCount} {ratingCount === 1 ? 'review' : 'reviews'})
              </Text>
            </View>
          </View>

          <View style={styles.verifiedTag} pointerEvents="none">
            <CheckCircle size={12} color="#10B981" />
            <Text style={styles.verifiedText}>Turf Host Verified Arena</Text>
          </View>

          {galleryImages.length > 1 && (
            <View style={styles.photoCounterPill} pointerEvents="none">
              <Text style={styles.photoCounterText}>
                {activePhotoIndex + 1} / {galleryImages.length}
              </Text>
            </View>
          )}
        </View>

        {galleryImages.length > 1 && (
          <ScrollView
            ref={thumbScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbRow}
          >
            {galleryImages.map((imgUri, idx) => {
              const isActive = idx === activePhotoIndex;
              return (
                <TouchableOpacity
                  key={`${imgUri}-${idx}`}
                  onPress={() => handleSelectPhoto(idx)}
                  activeOpacity={0.85}
                  style={[
                    styles.thumbItem,
                    {
                      borderColor: isActive ? colors.primary : colors.border,
                      borderWidth: isActive ? 2 : 1,
                    },
                  ]}
                >
                  <Image source={{ uri: imgUri }} style={styles.thumbImg} resizeMode="cover" />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* 2. Venue Details Card */}
        <Card style={styles.card}>
          <Text variant="title1" style={styles.venueTitle}>
            {venue.name}
          </Text>

          <View style={styles.locationRow}>
            <MapPin size={15} color={colors.primary} />
            <Text variant="subheadline" color={colors.mutedForeground} style={styles.locationText}>
              {[
                venue.address?.street,
                venue.address?.area,
                venue.address?.city,
                venue.address?.state,
              ]
                .filter(Boolean)
                .join(', ') || 'Betul, Madhya Pradesh'}
            </Text>
          </View>

          {venue.description ? (
            <FormattedText
              text={venue.description}
              variant="body"
              color={colors.mutedForeground}
              boldColor={colors.foreground}
              style={styles.description}
            />
          ) : null}

          <View style={styles.sportsBadgeRow}>
            {(venue.sports || []).map((sp: string) => (
              <Badge key={sp} label={sp.charAt(0) + sp.slice(1).toLowerCase()} variant="default" />
            ))}
          </View>
        </Card>

        {/* 3. Amenities Card (if available) */}
        {amenities.length > 0 && (
          <Card style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Sparkles size={18} color={colors.primary} />
              <Text variant="title3" style={styles.sectionHeader}>
                Facilities & Amenities
              </Text>
            </View>
            <View style={styles.amenitiesGrid}>
              {amenities.map(am => (
                <View
                  key={am}
                  style={[
                    styles.amenityPill,
                    { backgroundColor: colors.muted, borderColor: colors.border },
                  ]}
                >
                  <Text variant="caption" color={colors.foreground} style={{ fontWeight: '600' }}>
                    {am
                      .split('_')
                      .map(w => w.charAt(0) + w.slice(1).toLowerCase())
                      .join(' ')}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        )}

        {/* 4. Ground Rules Card (if available) */}
        {rules.length > 0 && (
          <Card style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <ShieldCheck size={18} color={colors.primary} />
              <Text variant="title3" style={styles.sectionHeader}>
                Venue Rules & Guidelines
              </Text>
            </View>
            <View style={{ gap: 8 }}>
              {rules.map((rule, idx) => (
                <View key={idx} style={styles.ruleRow}>
                  <Text variant="caption" color={colors.primary} style={{ fontWeight: '800' }}>
                    •
                  </Text>
                  <Text
                    variant="subheadline"
                    color={colors.mutedForeground}
                    style={{ flex: 1, lineHeight: 19 }}
                  >
                    {rule}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        )}

        {/* Cancellation Policy Card (if provided by venue) */}
        {cancellationPolicyText ? (
          <Card style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <ShieldCheck size={18} color={colors.primary} />
              <Text variant="title3" style={styles.sectionHeader}>
                Cancellation Policy
              </Text>
            </View>
            <Text variant="subheadline" color={colors.mutedForeground} style={{ lineHeight: 20 }}>
              {cancellationPolicyText}
            </Text>
          </Card>
        ) : null}

        {/* 5. Live Matches at Venue */}
        {venueLiveMatches.length > 0 && (
          <Card style={styles.card}>
            <Text variant="title3" style={{ marginBottom: 8 }}>
              Live at this venue
            </Text>
            <View style={{ gap: 8 }}>
              {venueLiveMatches.map((m: any) => {
                const teams = m.scoreboard?.teams || m.teams || [];
                const t1 = teams[0];
                const t2 = teams[1];
                return (
                  <TouchableOpacity
                    key={m.id}
                    activeOpacity={0.85}
                    onPress={() => {
                      haptic.light();
                      router.push(`/matches/${encodeURIComponent(m.id)}` as any);
                    }}
                    style={styles.liveMatchRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: '#6EE7B7', fontSize: 11, fontWeight: '800' }}>
                        LIVE · {m.sport}
                      </Text>
                      <Text style={{ color: '#FFFFFF', fontWeight: '700', marginTop: 2 }}>
                        {t1?.shortName || 'T1'} {t1?.primaryText ?? String(t1?.score ?? 0)} vs{' '}
                        {t2?.shortName || 'T2'} {t2?.primaryText ?? String(t2?.score ?? 0)}
                      </Text>
                    </View>
                    <ArrowRight size={16} color="#6EE7B7" />
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        )}

        {/* 6. Verified Player Reviews */}
        <Card style={styles.card}>
          <View style={styles.sectionHeaderRow}>
            <MessageSquare size={18} color={colors.primary} />
            <Text variant="title3" style={styles.sectionHeader}>
              Player Reviews &amp; Ratings
            </Text>
          </View>

          {reviewsLoading ? (
            <View style={{ paddingVertical: 16, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : ratingCount === 0 && reviewsList.length === 0 ? (
            <View style={[styles.emptyReviewsBox, { backgroundColor: colors.muted }]}>
              <Star size={24} color="#F59E0B" />
              <Text variant="subheadline" style={{ fontWeight: '700', marginTop: 8 }}>
                No verified player reviews yet
              </Text>
              <Text
                variant="caption"
                color={colors.mutedForeground}
                style={{ textAlign: 'center', marginTop: 4 }}
              >
                Book a slot and rate your match experience right from your Booking Pass after play.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              {/* Summary & Distribution */}
              <View
                style={[
                  styles.reviewSummaryBox,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <View style={styles.reviewScoreCol}>
                  <Text variant="title1" style={{ fontWeight: '800', fontSize: 30 }}>
                    {ratingScore}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
                    {[1, 2, 3, 4, 5].map(starVal => (
                      <Star
                        key={starVal}
                        size={12}
                        color="#F59E0B"
                        fill={Number(rawAvg || 0) >= starVal - 0.3 ? '#F59E0B' : 'transparent'}
                      />
                    ))}
                  </View>
                  <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
                    {ratingCount} {ratingCount === 1 ? 'review' : 'reviews'}
                  </Text>
                </View>

                <View style={styles.reviewDistCol}>
                  {[5, 4, 3, 2, 1].map(starVal => {
                    const count = reviewsMeta?.ratingDistribution?.[starVal] ?? 0;
                    const pct = ratingCount > 0 ? Math.round((count / ratingCount) * 100) : 0;
                    return (
                      <View key={starVal} style={styles.distRow}>
                        <Text
                          variant="caption"
                          color={colors.mutedForeground}
                          style={{ width: 18, fontWeight: '600' }}
                        >
                          {starVal}★
                        </Text>
                        <View style={[styles.distTrack, { backgroundColor: `${colors.border}` }]}>
                          <View
                            style={[
                              styles.distFill,
                              { width: `${pct}%`, backgroundColor: '#F59E0B' },
                            ]}
                          />
                        </View>
                        <Text
                          variant="caption"
                          color={colors.mutedForeground}
                          style={{ width: 22, textAlign: 'right' }}
                        >
                          {count}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* Individual Reviews */}
              {reviewsList.map(rev => (
                <View key={rev.id} style={[styles.reviewItem, { borderTopColor: colors.border }]}>
                  <View style={styles.reviewItemHeader}>
                    <View style={{ flex: 1 }}>
                      <Text variant="subheadline" style={{ fontWeight: '700' }}>
                        {rev.authorName || 'Verified Player'}
                      </Text>
                      <Text variant="caption" color={colors.mutedForeground}>
                        {rev.createdAt
                          ? new Date(rev.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : 'Verified Booking'}
                      </Text>
                    </View>
                    <View style={styles.reviewStarPill}>
                      <Star size={11} color="#F59E0B" fill="#F59E0B" />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: colors.foreground }}>
                        {rev.rating}.0
                      </Text>
                    </View>
                  </View>

                  {rev.comment ? (
                    <Text
                      variant="body"
                      color={colors.foreground}
                      style={{ marginTop: 6, lineHeight: 20 }}
                    >
                      {rev.comment}
                    </Text>
                  ) : null}

                  {rev.reply ? (
                    <View
                      style={[
                        styles.ownerReplyBox,
                        { backgroundColor: colors.muted, borderLeftColor: colors.primary },
                      ]}
                    >
                      <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                        Venue Host Reply
                      </Text>
                      <Text
                        variant="caption"
                        color={colors.mutedForeground}
                        style={{ marginTop: 2, lineHeight: 17 }}
                      >
                        {rev.reply}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ))}

              {(reviewsMeta?.total || 0) > reviewsList.length && (
                <Button
                  title={`Show More Reviews (${(reviewsMeta?.total || 0) - reviewsList.length} left)`}
                  variant="outline"
                  onPress={() => {
                    haptic.selection();
                    setReviewsLimit(prev => prev + 10);
                  }}
                />
              )}
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Sticky Bottom Booking Button */}
      <View
        style={[
          styles.floatingBottomBar,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 16),
            paddingLeft: Math.max(insets.left, horizontalPadding),
            paddingRight: Math.max(insets.right, horizontalPadding),
          },
        ]}
      >
        <View
          style={{
            maxWidth: 880 - horizontalPadding * 2,
            width: '100%',
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View>
            <Text variant="caption" color={colors.mutedForeground} style={{ fontWeight: '600' }}>
              {startingPricePaise ? 'Starting from' : 'Instant Confirmation'}
            </Text>
            {startingPricePaise ? (
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                <MoneyText paise={startingPricePaise} variant="title2" color={colors.primary} />
                <Text variant="caption" color={colors.mutedForeground}>
                  / hour
                </Text>
              </View>
            ) : (
              <Text variant="subheadline" color={colors.foreground} style={{ fontWeight: '700' }}>
                Check Live Slots
              </Text>
            )}
          </View>

          <TouchableOpacity
            style={[styles.floatingBookBtn, { backgroundColor: colors.primary }]}
            onPress={handleGoToSlotSelection}
            activeOpacity={0.85}
          >
            <Text variant="subheadline" style={styles.floatingBookBtnText}>
              Book Slot
            </Text>
            <ArrowRight size={16} color="#FFFFFF" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 16,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  heroWrapper: {
    position: 'relative',
    height: 220,
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  heroCarousel: {
    width: '100%',
    height: '100%',
  },
  heroImage: {
    height: '100%',
  },
  heroOverlayTop: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sportBadge: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  sportBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
    gap: 4,
  },
  ratingBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  ratingCountText: {
    color: '#94A3B8',
    fontSize: 10,
  },
  verifiedTag: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(5, 46, 22, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.5)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    gap: 5,
  },
  verifiedText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  photoCounterPill: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  photoCounterText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  thumbRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 2,
  },
  thumbItem: {
    width: 72,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  card: {
    padding: 16,
    borderRadius: 18,
  },
  venueTitle: {
    fontWeight: '800',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 5,
  },
  locationText: {
    flex: 1,
    fontSize: 13,
  },
  description: {
    marginTop: 10,
    lineHeight: 20,
  },
  sportsBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionHeader: {
    fontWeight: '700',
  },
  amenitiesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  amenityPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  liveMatchRow: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  floatingBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  floatingBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 24,
  },
  floatingBookBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  headerFavBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyReviewsBox: {
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
  },
  reviewSummaryBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  reviewScoreCol: {
    alignItems: 'center',
    minWidth: 74,
  },
  reviewDistCol: {
    flex: 1,
    gap: 4,
  },
  distRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  distTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  distFill: {
    height: '100%',
    borderRadius: 3,
  },
  reviewItem: {
    borderTopWidth: 1,
    paddingTop: 12,
  },
  reviewItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reviewStarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C722',
    borderColor: '#F59E0B55',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  ownerReplyBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    borderLeftWidth: 3,
  },
});
