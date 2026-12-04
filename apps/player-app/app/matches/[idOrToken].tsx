import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, ChevronLeft, RefreshCw, Share2, Sparkles, Wifi, X, Zap } from 'lucide-react-native';
import {
  BottomSheet,
  MOTION,
  TactilePressable,
  Text,
  haptic,
  mobileApi,
  useAuth,
  useTheme,
} from '@turfhub/mobile-core';

type MatchTab = 'live' | 'scorecard' | 'timeline' | 'teams';
type FollowGranularity = 'ALL_EVENTS' | 'MILESTONES' | 'RESULT_ONLY';

interface MobilePublicMatch {
  id: string;
  sport: string;
  variant?: string;
  depth?: string;
  status: string;
  venue: { venueName: string; city: string };
  teams: Array<{ teamId: string; name: string; shortName: string; colour?: string }>;
  participants: Array<{
    participantId: string;
    displayName: string;
    teamId: string;
    role?: string;
  }>;
  lastSeq: number;
  scoreboard: {
    status: string;
    seq: number;
    teams?: Array<{
      teamId: string;
      name: string;
      shortName: string;
      colour?: string;
      primaryText?: string;
      secondaryText?: string;
      score?: unknown;
    }>;
    clock?: { formatted?: string };
    currentPeriod?: string;
    liveDetails?: Record<string, unknown>;
  };
  scorecard?: { sections?: Array<Record<string, unknown>> };
  timeline?: Array<{
    seq: number;
    type: string;
    message?: { key?: string; params?: Record<string, unknown> };
  }>;
  highlights?: Array<{
    seq: number;
    kind: string;
    message?: { key?: string; params?: Record<string, unknown> };
  }>;
}

const DEMO_FALLBACK: MobilePublicMatch = {
  id: 'demo-cricket',
  sport: 'CRICKET',
  variant: 'Box Cricket · 8 overs',
  depth: 'STANDARD',
  status: 'LIVE',
  venue: { venueName: 'Apex Sports Arena · Pitch 1', city: 'Bengaluru' },
  teams: [
    { teamId: 't1', shortName: 'ALP', name: 'Alpha XI', colour: '#15803D' },
    { teamId: 't2', shortName: 'BET', name: 'Beta Warriors', colour: '#B45309' },
  ],
  participants: [
    { participantId: 'p1', displayName: 'Arjun K.', teamId: 't1', role: 'Batter' },
    { participantId: 'p2', displayName: 'Vikram P.', teamId: 't2', role: 'Bowler' },
  ],
  lastSeq: 42,
  scoreboard: {
    status: 'LIVE',
    seq: 42,
    teams: [
      {
        teamId: 't1',
        shortName: 'ALP',
        name: 'Alpha XI',
        primaryText: '118/3',
        secondaryText: '6.4/8 ov',
        colour: '#15803D',
      },
      {
        teamId: 't2',
        shortName: 'BET',
        name: 'Beta Warriors',
        primaryText: '141/6',
        colour: '#B45309',
      },
    ],
    liveDetails: {
      runRate: 17.7,
      requiredRunRate: 18.0,
      target: 142,
      runsNeeded: 24,
      ballsRemaining: 8,
      freeHitPending: true,
    },
  },
  scorecard: { sections: [] },
  timeline: [
    {
      seq: 42,
      type: 'BALL',
      message: { key: 'Vikram P. to Arjun K., no-ball + 1 leg bye', params: {} },
    },
    {
      seq: 41,
      type: 'WICKET',
      message: { key: 'Neha R. caught by Akash S. off Vikram P. (21 off 11)', params: {} },
    },
  ],
  highlights: [
    {
      seq: 40,
      kind: 'BOUNDARY_SIX',
      message: { key: 'SIX! Arjun K. strikes it clean (44* off 19)', params: {} },
    },
  ],
};

export default function PlayerLiveMatchScreen() {
  const { idOrToken, lang: qLang } = useLocalSearchParams<{ idOrToken: string; lang?: string }>();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { isAuthenticated } = useAuth();

  const [lang, setLang] = useState<'en' | 'hi'>(qLang === 'hi' ? 'hi' : 'en');
  const [tab, setTab] = useState<MatchTab>('live');
  const [match, setMatch] = useState<MobilePublicMatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [following, setFollowing] = useState(false);
  const [granularity, setGranularity] = useState<FollowGranularity>('MILESTONES');
  const [followSheetVisible, setFollowSheetVisible] = useState(false);
  const [dataSaver, setDataSaver] = useState(false);
  const [showBanner, setShowBanner] = useState(true);

  const isHi = lang === 'hi';
  const lineHeightBody = isHi ? 25 : 20;

  const loadMatch = useCallback(async () => {
    const token = idOrToken || 'demo-cricket';
    if (token === 'demo-cricket' || token === 'cricket') {
      setMatch(DEMO_FALLBACK);
      setLoading(false);
      return;
    }
    try {
      const res = await mobileApi.get<MobilePublicMatch>(`/matches/${encodeURIComponent(token)}`);
      setMatch(res);
    } catch {
      if (token.startsWith('demo-')) setMatch(DEMO_FALLBACK);
    } finally {
      setLoading(false);
    }
  }, [idOrToken]);

  useEffect(() => {
    void loadMatch();
  }, [loadMatch]);

  useEffect(() => {
    if (!isAuthenticated || !match?.id || match.id.startsWith('demo-')) return;
    mobileApi
      .get<{ following: boolean; granularity: FollowGranularity }>(
        `/me/matches/${encodeURIComponent(match.id)}/follow`,
      )
      .then(res => {
        setFollowing(Boolean(res.following));
        if (res.granularity) setGranularity(res.granularity);
      })
      .catch(() => {});
  }, [isAuthenticated, match?.id]);

  // Adaptive live poll (5s regular, 12s Data Saver)
  useEffect(() => {
    if (!match || match.id.startsWith('demo-') || match.status !== 'LIVE') return;
    const ms = dataSaver ? 12000 : 5000;
    const id = setInterval(() => {
      mobileApi
        .get<{ seq: number; scoreboard: MobilePublicMatch['scoreboard'] }>(
          `/matches/${encodeURIComponent(idOrToken || match.id)}/scoreboard`,
        )
        .then(sb => {
          if (sb && typeof sb.seq === 'number' && sb.seq > match.lastSeq) {
            void loadMatch();
          }
        })
        .catch(() => {});
    }, ms);
    return () => clearInterval(id);
  }, [match, dataSaver, idOrToken, loadMatch]);

  const applyFollowChoice = async (next: FollowGranularity | 'UNFOLLOW') => {
    setFollowSheetVisible(false);
    if (!match) return;
    if (!isAuthenticated) {
      router.push('/(auth)/login');
      return;
    }
    if (next === 'UNFOLLOW') {
      setFollowing(false);
      if (!match.id.startsWith('demo-')) {
        await mobileApi
          .delete(`/me/matches/${encodeURIComponent(match.id)}/follow`)
          .catch(() => {});
      }
      return;
    }
    setFollowing(true);
    setGranularity(next);
    if (!match.id.startsWith('demo-')) {
      await mobileApi
        .post(`/me/matches/${encodeURIComponent(match.id)}/follow`, { granularity: next })
        .catch(() => {});
    }
  };

  const handleShare = async () => {
    if (!match) return;
    const t1 = match.teams[0]?.name || 'Team 1';
    const t2 = match.teams[1]?.name || 'Team 2';
    await Share.share({
      message: `${t1} vs ${t2} — Follow live on TurfHub: https://turfhub.in/m/${encodeURIComponent(
        idOrToken || match.id,
      )}`,
    }).catch(() => {});
  };

  if (loading || !match) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.topBar}>
          <TactilePressable
            onPress={() => router.back()}
            hapticFeedback="light"
            style={styles.iconBtn}
          >
            <ChevronLeft size={22} color={colors.foreground} />
          </TactilePressable>
          <Text variant="title3" style={[styles.topTitle, { color: colors.foreground }]}>
            {loading
              ? isHi
                ? 'लोड हो रहा है...'
                : 'Loading match...'
              : isHi
                ? 'मैच उपलब्ध नहीं है'
                : 'Match unavailable'}
          </Text>
        </View>
        {loading && (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        )}
      </SafeAreaView>
    );
  }

  const heroBg = isDark ? '#0B1220' : '#0F172A';
  const cardBg = isDark ? colors.card : '#FFFFFF';
  const sbTeams = match.scoreboard?.teams || [];
  const t1 = sbTeams[0] || {
    shortName: match.teams[0]?.shortName || 'T1',
    name: match.teams[0]?.name || 'Team 1',
    primaryText: '0',
    colour: match.teams[0]?.colour || '#15803D',
  };
  const t2 = sbTeams[1] || {
    shortName: match.teams[1]?.shortName || 'T2',
    name: match.teams[1]?.name || 'Team 2',
    primaryText: '0',
    colour: match.teams[1]?.colour || '#B45309',
  };

  const latestHighlight = match.highlights?.[match.highlights.length - 1];
  const highlightTitle = latestHighlight?.message?.key || '';
  const ld = match.scoreboard?.liveDetails || {};
  const metaSummary =
    match.sport === 'CRICKET' && ld.runRate !== undefined
      ? isHi
        ? `CRR ${Number(ld.runRate).toFixed(2)}${ld.target ? ` · लक्ष्य ${String(ld.target)}` : ''}`
        : `CRR ${Number(ld.runRate).toFixed(2)}${ld.target ? ` · Target ${String(ld.target)}` : ''}`
      : match.scoreboard?.clock?.formatted
        ? `${match.scoreboard.currentPeriod || ''} · ${match.scoreboard.clock.formatted}`
        : `${match.sport} · ${match.status}`;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <TactilePressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hapticFeedback="light"
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <ChevronLeft size={22} color={colors.foreground} />
        </TactilePressable>

        <View style={{ flex: 1 }}>
          <Text
            variant="subheadline"
            numberOfLines={1}
            style={[styles.topTitle, { color: colors.foreground }]}
          >
            {match.venue.venueName}
          </Text>
          <Text variant="caption" style={[styles.topSub, { color: colors.mutedForeground }]}>
            {match.variant || match.sport}
          </Text>
        </View>

        <TactilePressable
          accessibilityRole="button"
          hapticFeedback="selection"
          onPress={() => setLang(l => (l === 'en' ? 'hi' : 'en'))}
          style={[styles.pillBtn, { borderColor: colors.border }]}
        >
          <Text
            variant="caption"
            style={{ color: colors.foreground, fontWeight: '800', fontSize: 12 }}
          >
            {isHi ? 'EN' : 'हिं'}
          </Text>
        </TactilePressable>

        <TactilePressable
          accessibilityRole="button"
          hapticFeedback="selection"
          onPress={() => setFollowSheetVisible(true)}
          style={[
            styles.pillBtn,
            following
              ? { backgroundColor: colors.primary, borderColor: colors.primary }
              : { borderColor: colors.border },
          ]}
        >
          <Bell size={16} color={following ? colors.primaryForeground : colors.foreground} />
        </TactilePressable>

        <TactilePressable
          accessibilityRole="button"
          hapticFeedback="selection"
          onPress={() => void handleShare()}
          style={[styles.pillBtn, { borderColor: colors.border }]}
        >
          <Share2 size={16} color={colors.foreground} />
        </TactilePressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody}>
        {/* Shared Hero Scoreboard */}
        <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
          <View style={styles.heroHeaderRow}>
            <Text variant="caption" style={styles.heroMetaText}>
              {match.sport} · {match.depth || 'STANDARD'}
            </Text>
            <View style={styles.liveChip}>
              <View style={styles.liveDot} />
              <Text variant="caption" style={styles.liveChipText}>
                {match.status === 'LIVE' ? (isHi ? 'लाइव' : 'Live') : match.status}
              </Text>
            </View>
          </View>

          <View style={styles.scoreRow}>
            <View style={styles.teamLeft}>
              <View style={[styles.teamRail, { backgroundColor: t1.colour || '#15803D' }]} />
              <View style={[styles.teamBadge, { backgroundColor: t1.colour || '#15803D' }]}>
                <Text variant="caption" style={styles.teamBadgeText}>
                  {t1.shortName}
                </Text>
              </View>
              <View>
                <Text variant="bodyBold" style={styles.teamName}>
                  {t1.name}
                </Text>
                <Text variant="caption" style={styles.vsText}>
                  vs {t2.shortName} ({t2.primaryText ?? String(t2.score ?? 0)})
                </Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text variant="display" tabular style={styles.heroScore}>
                {t1.primaryText ?? String(t1.score ?? 0)}
              </Text>
              {t1.secondaryText ? (
                <Text variant="subheadline" tabular style={styles.overSub}>
                  {t1.secondaryText}
                </Text>
              ) : null}
            </View>
          </View>

          <Text variant="subheadline" style={[styles.metaSummary, { lineHeight: isHi ? 22 : 18 }]}>
            {metaSummary}
          </Text>

          {ld.freeHitPending ? (
            <View style={styles.freeHitPill}>
              <Zap size={12} color="#0F172A" />
              <Text variant="caption" style={styles.freeHitText}>
                {isHi ? 'फ्री हिट सक्रिय' : 'Free hit active'}
              </Text>
            </View>
          ) : null}
        </View>

        {showBanner && highlightTitle ? (
          <View style={styles.banner}>
            <Sparkles size={16} color="#0F172A" />
            <Text variant="subheadline" style={[styles.bannerText, { lineHeight: lineHeightBody }]}>
              {highlightTitle}
            </Text>
            <TactilePressable
              onPress={() => setShowBanner(false)}
              hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
              hapticFeedback="selection"
              style={{ padding: 6 }}
            >
              <X size={16} color="#0F172A" />
            </TactilePressable>
          </View>
        ) : null}

        {/* Tabs */}
        <View style={[styles.tabRow, { backgroundColor: cardBg, borderColor: colors.border }]}>
          {(
            [
              { k: 'live', en: 'Live', hi: 'लाइव' },
              { k: 'scorecard', en: 'Scorecard', hi: 'स्कोरकार्ड' },
              { k: 'timeline', en: 'Timeline', hi: 'टाइमलाइन' },
              { k: 'teams', en: 'Teams', hi: 'टीमें' },
            ] as const
          ).map(item => (
            <TactilePressable
              key={item.k}
              hapticFeedback="selection"
              scaleTo={MOTION.PRESS_SCALE_SUBTLE}
              onPress={() => setTab(item.k)}
              style={[styles.tabBtn, tab === item.k ? { backgroundColor: colors.primary } : null]}
            >
              <Text
                variant="caption"
                style={{
                  fontWeight: '800',
                  fontSize: 12,
                  color: tab === item.k ? colors.primaryForeground : colors.foreground,
                }}
              >
                {isHi ? item.hi : item.en}
              </Text>
            </TactilePressable>
          ))}
        </View>

        {tab === 'live' || tab === 'timeline' ? (
          <View
            style={[styles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}
          >
            <Text style={[styles.cardHeading, { color: colors.foreground }]}>
              {isHi ? 'ताज़ा कमेंट्री' : 'Latest commentary'}
            </Text>
            {(match.timeline || [])
              .slice()
              .reverse()
              .slice(0, tab === 'live' ? 10 : 50)
              .map(ev => (
                <View key={ev.seq} style={[styles.commRow, { borderTopColor: colors.border }]}>
                  <View style={styles.commBall}>
                    <Text style={styles.commBallText}>#{ev.seq}</Text>
                  </View>
                  <Text
                    style={{
                      flex: 1,
                      color: colors.foreground,
                      fontSize: 13,
                      lineHeight: lineHeightBody,
                    }}
                  >
                    {ev.message?.key || ev.type}
                  </Text>
                </View>
              ))}
          </View>
        ) : null}

        {tab === 'scorecard' ? (
          <View
            style={[styles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}
          >
            <Text style={[styles.cardHeading, { color: colors.foreground }]}>
              {isHi ? 'स्कोरकार्ड' : 'Scorecard'}
            </Text>
            {sbTeams.map(tm => (
              <View key={tm.teamId} style={styles.commRow}>
                <Text style={{ flex: 1, color: colors.foreground, fontWeight: '700' }}>
                  {tm.name}
                </Text>
                <Text style={{ color: colors.foreground, fontWeight: '900' }}>
                  {tm.primaryText ?? String(tm.score ?? 0)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {tab === 'teams' ? (
          <View
            style={[styles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}
          >
            <Text style={[styles.cardHeading, { color: colors.foreground }]}>
              {isHi ? 'टीमें' : 'Teams'}
            </Text>
            {match.teams.map(tm => (
              <View key={tm.teamId} style={{ paddingTop: 6, gap: 4 }}>
                <Text style={{ color: colors.foreground, fontWeight: '800' }}>
                  {tm.name} ({tm.shortName})
                </Text>
                {match.participants
                  .filter(p => p.teamId === tm.teamId)
                  .map(p => (
                    <Text
                      key={p.participantId}
                      style={{ color: colors.mutedForeground, fontSize: 13 }}
                    >
                      • {p.displayName} {p.role ? `(${p.role})` : ''}
                    </Text>
                  ))}
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TactilePressable
            hapticFeedback="selection"
            scaleTo={MOTION.PRESS_SCALE_SUBTLE}
            onPress={() => setDataSaver(s => !s)}
            style={[
              styles.dataBar,
              { flex: 1, borderColor: colors.border, backgroundColor: cardBg },
            ]}
          >
            <Wifi size={14} color={colors.primary} />
            <Text
              variant="caption"
              tabular
              style={{ fontSize: 12, color: colors.mutedForeground, fontWeight: '600' }}
            >
              {isHi
                ? `डेटा सेवर: ${dataSaver ? 'चालू (12s)' : 'बंद (5s)'}`
                : `Data saver: ${dataSaver ? 'On (12s)' : 'Off (5s)'}`}
            </Text>
          </TactilePressable>
          <TactilePressable
            accessibilityRole="button"
            accessibilityLabel="Refresh scoreboard"
            hapticFeedback="light"
            onPress={() => void loadMatch()}
            style={[
              styles.dataBar,
              {
                minWidth: 44,
                justifyContent: 'center',
                borderColor: colors.border,
                backgroundColor: cardBg,
              },
            ]}
          >
            <RefreshCw size={14} color={colors.primary} />
          </TactilePressable>
        </View>
      </ScrollView>

      {/* Follow Push Granularity Picker Sheet */}
      <BottomSheet
        visible={followSheetVisible}
        onClose={() => setFollowSheetVisible(false)}
        avoidKeyboard={false}
      >
        <View style={{ gap: 10, paddingTop: 4 }}>
          <Text
            variant="title3"
            style={[styles.cardHeading, { color: colors.foreground, fontSize: 16 }]}
          >
            {isHi ? 'मैच अलर्ट चुनें' : 'Follow Match Notifications'}
          </Text>
          {(
            [
              {
                k: 'ALL_EVENTS',
                en: 'All events (4s, 6s, wickets, goals)',
                hi: 'सभी बड़े पल (चौका, छक्का, विकेट)',
              },
              {
                k: 'MILESTONES',
                en: 'Milestones only (wickets, 50s, goals, result)',
                hi: 'मुख्य अपडेट (विकेट, गोल, अर्धशतक)',
              },
              { k: 'RESULT_ONLY', en: 'Final result only', hi: 'केवल अंतिम परिणाम' },
            ] as const
          ).map(opt => (
            <TactilePressable
              key={opt.k}
              hapticFeedback="selection"
              scaleTo={MOTION.PRESS_SCALE_SUBTLE}
              onPress={() => void applyFollowChoice(opt.k)}
              style={[
                styles.modalOption,
                {
                  borderColor: granularity === opt.k && following ? colors.primary : colors.border,
                },
              ]}
            >
              <Text variant="bodyBold" style={{ color: colors.foreground, fontWeight: '700' }}>
                {isHi ? opt.hi : opt.en}
              </Text>
            </TactilePressable>
          ))}
          {following && (
            <TactilePressable
              hapticFeedback="selection"
              scaleTo={MOTION.PRESS_SCALE_SUBTLE}
              onPress={() => void applyFollowChoice('UNFOLLOW')}
              style={[styles.modalOption, { borderColor: '#DC2626' }]}
            >
              <Text variant="bodyBold" style={{ color: '#DC2626', fontWeight: '800' }}>
                {isHi ? 'फ़ॉलो बंद करें' : 'Unfollow match'}
              </Text>
            </TactilePressable>
          )}
          <TactilePressable
            hapticFeedback="light"
            scaleTo={MOTION.PRESS_SCALE_SUBTLE}
            onPress={() => setFollowSheetVisible(false)}
            style={[styles.modalOption, { borderColor: colors.border }]}
          >
            <Text
              variant="bodyBold"
              style={{ color: colors.mutedForeground, fontWeight: '700', textAlign: 'center' }}
            >
              {isHi ? 'बंद करें' : 'Close'}
            </Text>
          </TactilePressable>
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  iconBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 15, fontWeight: '800' },
  topSub: { fontSize: 12 },
  pillBtn: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: { padding: 14, gap: 12 },
  heroCard: { borderRadius: 18, padding: 16, gap: 12 },
  heroHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroMetaText: { color: '#CBD5E1', fontSize: 12, fontWeight: '700' },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16,185,129,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#34D399' },
  liveChipText: { color: '#6EE7B7', fontSize: 11, fontWeight: '800' },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  teamLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teamRail: { width: 4, height: 34, borderRadius: 2 },
  teamBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  teamBadgeText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
  teamName: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  vsText: { color: '#CBD5E1', fontSize: 12 },
  heroScore: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'] },
  overSub: { color: '#CBD5E1', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  metaSummary: { color: '#E2E8F0', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  freeHitPill: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FBBF24',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  freeHitText: { color: '#0F172A', fontSize: 11, fontWeight: '800' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  bannerText: { flex: 1, color: '#0F172A', fontSize: 13, fontWeight: '800' },
  tabRow: { flexDirection: 'row', padding: 4, borderRadius: 14, borderWidth: 1, gap: 4 },
  tabBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  cardHeading: { fontSize: 14, fontWeight: '800' },
  commRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    alignItems: 'flex-start',
  },
  commBall: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  commBallText: {
    color: '#0F172A',
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  dataBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalCard: { borderRadius: 20, borderWidth: 1, padding: 18, gap: 10 },
  modalOption: { padding: 14, borderRadius: 12, borderWidth: 1.5 },
});
