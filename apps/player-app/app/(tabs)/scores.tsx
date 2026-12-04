import React, { useMemo, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Card,
  MOTION,
  Screen,
  TactilePressable,
  Text,
  haptic,
  mobileApi,
  useAuth,
  useCity,
  useQuery,
  useTheme,
  useTranslation,
} from '@turfhub/mobile-core';
import { ChevronRight, MapPin, Radio, Search, Sparkles } from 'lucide-react-native';

interface LiveTeamScore {
  teamId?: string;
  name?: string;
  shortName?: string;
  colour?: string;
  primaryText?: string;
  secondaryText?: string;
  score?: unknown;
}

interface LiveMatchItem {
  id: string;
  sport: string;
  variant?: string;
  title?: string;
  status: string;
  venue?: { venueName?: string; city?: string };
  teams?: LiveTeamScore[];
  scoreboard?: {
    teams?: LiveTeamScore[];
    status?: string;
  } | null;
}

const SPORT_FILTERS = [
  { key: 'ALL', en: 'All', hi: 'सभी' },
  { key: 'CRICKET', en: 'Cricket', hi: 'क्रिकेट' },
  { key: 'FOOTBALL', en: 'Football', hi: 'फ़ुटबॉल' },
  { key: 'BADMINTON', en: 'Badminton', hi: 'बैडमिंटन' },
  { key: 'KABADDI', en: 'Kabaddi', hi: 'कबड्डी' },
  { key: 'BASKETBALL', en: 'Basketball', hi: 'बास्केटबॉल' },
  { key: 'HOCKEY', en: 'Hockey', hi: 'हॉकी' },
  { key: 'VOLLEYBALL', en: 'Volleyball', hi: 'वॉलीबॉल' },
] as const;

export default function ScoresTabScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { locale } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const { selectedCity, openCityPicker } = useCity();
  const isHi = locale === 'hi';

  const [sportFilter, setSportFilter] = useState<string>('ALL');
  const [matchTokenInput, setMatchTokenInput] = useState('');

  const {
    data: liveData,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['scores-tab-live', selectedCity, sportFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (selectedCity) params.set('city', selectedCity);
      if (sportFilter !== 'ALL') params.set('sport', sportFilter);
      params.set('limit', '25');
      return mobileApi.get<{ data: LiveMatchItem[] }>(`/live?${params.toString()}`);
    },
    staleTime: 10 * 1000,
  });

  const { data: followingData, refetch: refetchFollowing } = useQuery({
    queryKey: ['scores-tab-following', user?.uid],
    queryFn: async () => mobileApi.get<{ data: any[] }>('/me/following/matches'),
    enabled: isAuthenticated,
    staleTime: 15 * 1000,
  });

  const liveMatches = useMemo(() => liveData?.data || [], [liveData]);
  const followingMatches = useMemo(() => followingData?.data || [], [followingData]);

  const onRefresh = async () => {
    haptic.light();
    await Promise.all([refetch(), isAuthenticated ? refetchFollowing() : Promise.resolve()]);
  };

  const openTokenMatch = useCallback(() => {
    const clean = matchTokenInput.trim();
    if (!clean) return;
    const extracted = clean.includes('/m/')
      ? clean.split('/m/').pop()?.split(/[?#]/)[0] || clean
      : clean;
    setMatchTokenInput('');
    router.push(`/matches/${encodeURIComponent(extracted)}`);
  }, [matchTokenInput, router]);

  const renderMatchRow = useCallback(
    (m: LiveMatchItem) => {
      const teams = m.scoreboard?.teams?.length ? m.scoreboard.teams : m.teams || [];
      const teamA = teams[0];
      const teamB = teams[1];
      const scoreA =
        teamA?.primaryText ??
        (teamA?.score !== undefined && teamA?.score !== null ? String(teamA.score) : '–');
      const scoreB =
        teamB?.primaryText ??
        (teamB?.score !== undefined && teamB?.score !== null ? String(teamB.score) : '–');
      const isLive = m.status === 'LIVE';

      return (
        <Card
          key={m.id}
          hapticFeedback="selection"
          onPress={() => router.push(`/matches/${encodeURIComponent(m.id)}`)}
          style={styles.matchCard}
        >
          <View style={styles.cardTop}>
            <View style={styles.liveTagRow}>
              <View
                style={[styles.statusDot, { backgroundColor: isLive ? '#16A34A' : colors.accent }]}
              />
              <Text
                variant="caption"
                color={isLive ? colors.primary : colors.accent}
                style={{ fontWeight: '700' }}
              >
                {m.status} · {m.sport}
              </Text>
            </View>
            <ChevronRight size={16} color={colors.mutedForeground} />
          </View>

          <View style={styles.teamsBlock}>
            <View style={styles.teamScoreLine}>
              <Text variant="bodyBold" style={{ flex: 1 }}>
                {teamA?.name || teamA?.shortName || 'Team A'}
              </Text>
              <Text variant="title3" tabular style={{ fontWeight: '800' }}>
                {scoreA}
              </Text>
            </View>
            <View style={styles.teamScoreLine}>
              <Text variant="bodyBold" color={colors.mutedForeground} style={{ flex: 1 }}>
                {teamB?.name || teamB?.shortName || 'Team B'}
              </Text>
              <Text
                variant="title3"
                tabular
                color={colors.mutedForeground}
                style={{ fontWeight: '700' }}
              >
                {scoreB}
              </Text>
            </View>
          </View>

          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 8 }}>
            {m.venue?.venueName || 'TurfHub Venue'}
            {m.venue?.city ? ` · ${m.venue.city}` : ''}
          </Text>
        </Card>
      );
    },
    [colors, router],
  );

  return (
    <Screen edges={['top']} style={{ backgroundColor: colors.background }}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Radio size={20} color={colors.primary} />
          <Text variant="title1" style={{ marginLeft: 8 }}>
            {isHi ? 'लाइव स्कोर' : 'Scores'}
          </Text>
        </View>
        <TactilePressable
          onPress={openCityPicker}
          hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
          hapticFeedback="selection"
          style={[styles.cityBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
        >
          <MapPin size={14} color={colors.primary} />
          <Text variant="caption" style={{ fontWeight: '600', marginLeft: 4 }}>
            {selectedCity}
          </Text>
        </TactilePressable>
      </View>

      <FlatList
        data={isLoading ? [] : liveMatches}
        keyExtractor={item => item.id}
        renderItem={({ item }) => renderMatchRow(item)}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerControls}>
            {/* Open Shared Match Code / Link */}
            <View
              style={[
                styles.lookupBox,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Search size={16} color={colors.mutedForeground} />
              <TextInput
                value={matchTokenInput}
                onChangeText={setMatchTokenInput}
                onSubmitEditing={openTokenMatch}
                returnKeyType="go"
                placeholder={
                  isHi ? 'मैच कोड या लिंक खोलें...' : 'Enter match ID or paste share link...'
                }
                placeholderTextColor={colors.mutedForeground}
                style={[styles.lookupInput, { color: colors.foreground }]}
              />
              {matchTokenInput.trim().length > 0 && (
                <TactilePressable
                  onPress={openTokenMatch}
                  hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
                  hapticFeedback="selection"
                  style={[styles.goBtn, { backgroundColor: colors.primary }]}
                >
                  <Text
                    variant="caption"
                    color={colors.primaryForeground}
                    style={{ fontWeight: '700' }}
                  >
                    {isHi ? 'खोलें' : 'Open'}
                  </Text>
                </TactilePressable>
              )}
            </View>

            {/* Sport Filters */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterStrip}
            >
              {SPORT_FILTERS.map(sf => {
                const active = sportFilter === sf.key;
                return (
                  <TactilePressable
                    key={sf.key}
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                    hapticFeedback="selection"
                    onPress={() => setSportFilter(sf.key)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? colors.primary : colors.card,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      variant="subheadline"
                      color={active ? colors.primaryForeground : colors.foreground}
                      style={{ fontWeight: '600' }}
                    >
                      {isHi ? sf.hi : sf.en}
                    </Text>
                  </TactilePressable>
                );
              })}
            </ScrollView>

            {/* Followed Matches */}
            {isAuthenticated && followingMatches.length > 0 && (
              <View style={styles.section}>
                <Text variant="title3" style={{ fontWeight: '700' }}>
                  {isHi ? 'फ़ॉलो किए गए मैच' : 'Matches you follow'}
                </Text>
                <View style={styles.listGap}>
                  {followingMatches.map((m: any) =>
                    renderMatchRow({
                      id: m.matchId || m.id,
                      sport: m.sport,
                      status: m.status,
                      venue: m.venue,
                      teams: m.teams,
                      scoreboard: m.scoreboard,
                    }),
                  )}
                </View>
              </View>
            )}

            <Text variant="title3" style={{ fontWeight: '700' }}>
              {isHi ? `${selectedCity} में लाइव` : `Live in ${selectedCity}`}
            </Text>
          </View>
        }
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
          ) : (
            <Card style={[styles.emptyCard, { backgroundColor: isDark ? '#0B1329' : colors.card }]}>
              <Sparkles size={20} color={colors.primary} />
              <Text variant="bodyBold" style={{ marginTop: 8 }}>
                {isHi ? 'अभी कोई सार्वजनिक मैच लाइव नहीं है' : 'No public matches live right now'}
              </Text>
              <Text variant="subheadline" color={colors.mutedForeground} style={{ marginTop: 4 }}>
                {isHi
                  ? 'डेमो स्कोरबोर्ड देखें या ऊपर शेयर लिंक पेस्ट करें।'
                  : 'Preview a live scoreboard below or paste a match share link above.'}
              </Text>
              <View style={styles.demoRow}>
                <TactilePressable
                  onPress={() => router.push('/matches/demo-cricket')}
                  style={[styles.demoBtn, { backgroundColor: colors.primary }]}
                >
                  <Text
                    variant="subheadline"
                    color={colors.primaryForeground}
                    style={{ fontWeight: '700' }}
                  >
                    {isHi ? 'क्रिकेट डेमो' : 'Live Cricket demo'}
                  </Text>
                </TactilePressable>
                <TactilePressable
                  onPress={() => router.push('/matches/demo-football')}
                  style={[
                    styles.demoBtn,
                    { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.muted },
                  ]}
                >
                  <Text variant="subheadline" style={{ fontWeight: '600' }}>
                    {isHi ? 'फ़ुटबॉल डेमो' : 'Football demo'}
                  </Text>
                </TactilePressable>
              </View>
            </Card>
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  cityBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 9999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerControls: {
    gap: 14,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  lookupBox: {
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lookupInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
  goBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  filterStrip: {
    gap: 8,
    paddingRight: 16,
  },
  filterPill: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 9999,
    borderWidth: 1,
    justifyContent: 'center',
  },
  section: { gap: 10 },
  listGap: { gap: 10 },
  matchCard: { padding: 14 },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  liveTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  teamsBlock: {
    marginTop: 10,
    gap: 4,
  },
  teamScoreLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  emptyCard: {
    padding: 18,
  },
  demoRow: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  demoBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
