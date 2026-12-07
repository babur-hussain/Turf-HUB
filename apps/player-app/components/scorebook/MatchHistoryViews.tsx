import React, { useState, useCallback } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import {
  Card,
  MOTION,
  TactilePressable,
  Text,
  getGridCardWidth,
  useResponsiveLayout,
  useTheme,
} from '@turfhub/mobile-core';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  EyeOff,
  Share2,
} from 'lucide-react-native';
import {
  GATE_COPY,
  GATE_HISTORY_MATCHES,
  type GateLang,
  type HistoryMatchFixture,
} from './profile-gate-fixtures';

interface MatchHistoryListViewProps {
  lang: GateLang;
  onBack?: () => void;
  onSelectMatch: (matchId: string) => void;
}

export function MatchHistoryListView({ lang, onBack, onSelectMatch }: MatchHistoryListViewProps) {
  const { colors } = useTheme();
  const { width, horizontalPadding, twoColumnOnTablet } = useResponsiveLayout();
  const listMaxWidth = Math.min(width, 880);
  const cardWidth =
    twoColumnOnTablet > 1
      ? getGridCardWidth(listMaxWidth - horizontalPadding * 2, twoColumnOnTablet, 12)
      : undefined;
  const copy = GATE_COPY[lang];
  const [sportFilter, setSportFilter] = useState<'all' | 'cricket' | 'football' | 'badminton'>(
    'all',
  );

  const items = GATE_HISTORY_MATCHES.filter(m =>
    sportFilter === 'all' ? true : m.sport === sportFilter,
  );

  const renderMatchItem = useCallback(
    ({ item: m }: { item: HistoryMatchFixture }) => {
      const isWin = m.result === 'WIN';
      return (
        <Card
          key={m.matchId}
          onPress={() => onSelectMatch(m.matchId)}
          style={[
            styles.itemCard,
            cardWidth ? { width: cardWidth } : undefined,
            { marginBottom: 12 },
          ]}
        >
          <View style={styles.itemTop}>
            <View
              style={[
                styles.resultChip,
                {
                  backgroundColor: isWin ? '#11833B' : colors.muted,
                  borderColor: isWin ? '#11833B' : colors.border,
                },
              ]}
            >
              <Text
                variant="caption"
                color={isWin ? '#FFFFFF' : colors.foreground}
                style={{ fontWeight: '700' }}
              >
                {m.resultLabel[lang]}
              </Text>
            </View>
            <View style={styles.verifRow}>
              {m.verification === 'VERIFIED_BOOKING' && (
                <CheckCircle2 size={14} color={colors.primary} style={{ marginRight: 4 }} />
              )}
              <Text
                variant="caption"
                color={
                  m.verification === 'VERIFIED_BOOKING' ? colors.primary : colors.mutedForeground
                }
                style={{ fontWeight: '600' }}
              >
                {m.verification === 'VERIFIED_BOOKING' ? copy.verifiedTag : copy.unlinkedTag}
              </Text>
            </View>
          </View>

          <Text variant="subheadline" color={colors.mutedForeground} style={{ marginTop: 6 }}>
            {m.sportLabel[lang]} · {m.variantLabel[lang]}
          </Text>

          <View style={styles.scoreLine}>
            <Text variant="title3" tabular style={{ fontWeight: '700', flex: 1 }}>
              {m.teamName} {m.teamScoreText} vs {m.opponentName} {m.opponentScoreText}
            </Text>
            <ChevronRight size={18} color={colors.mutedForeground} />
          </View>

          <Text variant="bodyBold" tabular color={colors.primary} style={{ marginTop: 4 }}>
            {m.personalLine[lang]}
          </Text>
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
            {m.venueName[lang]} · {m.dateLabel[lang]}
          </Text>
        </Card>
      );
    },
    [cardWidth, colors, copy, lang, onSelectMatch],
  );

  return (
    <FlatList
      key={`history-cols-${twoColumnOnTablet}`}
      numColumns={twoColumnOnTablet}
      columnWrapperStyle={twoColumnOnTablet > 1 ? { gap: 12 } : undefined}
      data={items}
      keyExtractor={item => item.matchId}
      renderItem={renderMatchItem}
      contentContainerStyle={[
        styles.scroll,
        {
          paddingHorizontal: horizontalPadding,
          maxWidth: 880,
          width: '100%',
          alignSelf: 'center',
        },
      ]}
      showsVerticalScrollIndicator={false}
      initialNumToRender={10}
      windowSize={5}
      ListHeaderComponent={
        <View style={{ gap: 14, marginBottom: 4 }}>
          <View style={styles.headerRow}>
            {onBack && (
              <TactilePressable
                onPress={onBack}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                style={styles.backBtn}
              >
                <ArrowLeft size={20} color={colors.foreground} />
              </TactilePressable>
            )}
            <Text variant="title1" style={{ flex: 1 }}>
              {copy.history}
            </Text>
          </View>

          {/* Filter Pills */}
          <View style={styles.filterRow}>
            {(
              [
                { id: 'all', en: 'All sports', hi: 'सभी खेल' },
                { id: 'cricket', en: 'Cricket', hi: 'क्रिकेट' },
                { id: 'football', en: 'Football', hi: 'फ़ुटबॉल' },
                { id: 'badminton', en: 'Badminton', hi: 'बैडमिंटन' },
              ] as const
            ).map(pill => {
              const active = sportFilter === pill.id;
              return (
                <TactilePressable
                  key={pill.id}
                  hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
                  hapticFeedback="selection"
                  onPress={() => setSportFilter(pill.id)}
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
                    {pill[lang]}
                  </Text>
                </TactilePressable>
              );
            })}
          </View>
        </View>
      }
    />
  );
}

interface HistoryMatchDetailViewProps {
  lang: GateLang;
  match?: HistoryMatchFixture;
  onBack?: () => void;
  onShare: () => void;
}

export function HistoryMatchDetailView({
  lang,
  match = GATE_HISTORY_MATCHES[0],
  onBack,
  onShare,
}: HistoryMatchDetailViewProps) {
  const { colors, isDark } = useTheme();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const copy = GATE_COPY[lang];
  const [hiddenState, setHiddenState] = useState(false);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        {
          paddingHorizontal: horizontalPadding,
          maxWidth: readableMaxWidth,
          width: '100%',
          alignSelf: 'center',
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        {onBack && (
          <TactilePressable onPress={onBack} style={styles.backBtn}>
            <ArrowLeft size={20} color={colors.foreground} />
          </TactilePressable>
        )}
        <Text variant="title2" style={{ flex: 1 }}>
          {match.sportLabel[lang]}
        </Text>
      </View>

      {/* Scoreboard Summary Hero (Calm S4/S5 Continuity) */}
      <View
        style={[
          styles.heroBanner,
          {
            backgroundColor: isDark ? '#0B1329' : '#0F172A',
            borderColor: colors.border,
          },
        ]}
      >
        <Text variant="caption" color="#94A3B8">
          {match.venueName[lang]} · {match.dateLabel[lang]}
        </Text>
        <View style={styles.teamScorePair}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold" color="#FFFFFF">
              {match.teamName}
            </Text>
            <Text variant="title1" tabular color="#22C55E" style={{ fontWeight: '800' }}>
              {match.teamScoreText}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold" color="#CBD5E1">
              {match.opponentName}
            </Text>
            <Text variant="title1" tabular color="#E2E8F0" style={{ fontWeight: '700' }}>
              {match.opponentScoreText}
            </Text>
          </View>
        </View>
        <View style={styles.heroFooterRow}>
          <Text variant="bodyBold" color="#FFFFFF">
            {match.resultLabel[lang]}
          </Text>
          <Text variant="caption" color="#94A3B8">
            {match.variantLabel[lang]}
          </Text>
        </View>
      </View>

      {/* Your Performance Card */}
      <View style={styles.sectionBlock}>
        <Text variant="title2" style={{ fontWeight: '700' }}>
          {copy.yourPerformance}
        </Text>
        <Card>
          {match.statsBreakdown.map((row, idx) => (
            <View
              key={idx}
              style={[
                styles.perfRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
              ]}
            >
              <Text variant="subheadline" color={colors.mutedForeground}>
                {row.label[lang]}
              </Text>
              <Text variant="bodyBold" tabular style={{ flex: 1, textAlign: 'right' }}>
                {row.value}
              </Text>
            </View>
          ))}
        </Card>
      </View>

      {/* Highlights */}
      {match.highlights.length > 0 && (
        <View style={styles.sectionBlock}>
          <Text variant="title3" style={{ fontWeight: '700' }}>
            {copy.keyMoments}
          </Text>
          <Card style={styles.momentsCard}>
            {match.highlights.map((hl, idx) => (
              <Text key={idx} variant="body" style={idx > 0 ? { marginTop: 6 } : undefined}>
                • {hl[lang]}
              </Text>
            ))}
          </Card>
        </View>
      )}

      {/* Action Strip */}
      <View style={styles.actionsCol}>
        <TactilePressable
          onPress={onShare}
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
        >
          <Share2 size={18} color={colors.primaryForeground} style={{ marginRight: 8 }} />
          <Text variant="bodyBold" color={colors.primaryForeground}>
            {copy.sharePerfCard}
          </Text>
        </TactilePressable>

        <View style={styles.dualBtnRow}>
          <TactilePressable
            onPress={() => setHiddenState(h => !h)}
            hapticFeedback="selection"
            style={[
              styles.outlineBtn,
              { flex: 1, borderColor: colors.border, backgroundColor: colors.card },
            ]}
          >
            <EyeOff size={16} color={colors.foreground} style={{ marginRight: 6 }} />
            <Text variant="subheadline" style={{ fontWeight: '600', flexShrink: 1 }}>
              {copy.hideFromProfile} {hiddenState ? '✓' : ''}
            </Text>
          </TactilePressable>
          <TactilePressable
            hapticFeedback="light"
            style={[
              styles.outlineBtn,
              { flex: 1, borderColor: colors.border, backgroundColor: colors.card },
            ]}
          >
            <AlertTriangle size={16} color={colors.accent} style={{ marginRight: 6 }} />
            <Text variant="subheadline" style={{ fontWeight: '600', flexShrink: 1 }}>
              {copy.reportMistake}
            </Text>
          </TactilePressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 40, gap: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterPill: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 9999,
    borderWidth: 1,
    justifyContent: 'center',
  },
  listGap: { gap: 12 },
  itemCard: { padding: 14 },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  resultChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  verifRow: { flexDirection: 'row', alignItems: 'center' },
  scoreLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 8,
  },
  heroBanner: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  teamScorePair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  heroFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(148,163,184,0.22)',
    paddingTop: 10,
  },
  sectionBlock: { gap: 8 },
  perfRow: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  momentsCard: { padding: 14 },
  actionsCol: { gap: 10 },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  dualBtnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  outlineBtn: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
