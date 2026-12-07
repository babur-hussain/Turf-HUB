import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  Card,
  MOTION,
  TactilePressable,
  Text,
  useResponsiveLayout,
  useTheme,
} from '@turfhub/mobile-core';
import {
  Award,
  CheckCircle2,
  ChevronRight,
  MapPin,
  Shield,
  SlidersHorizontal,
} from 'lucide-react-native';
import {
  GATE_ACHIEVEMENTS,
  GATE_COPY,
  GATE_PROFILE,
  GATE_SPORT_STATS,
  type GateLang,
  type GateSport,
} from './profile-gate-fixtures';

interface ScorebookProfileViewProps {
  lang: GateLang;
  sport: GateSport;
  onSelectSport: (s: GateSport) => void;
  onOpenHistory: () => void;
  onOpenMatch: (matchId: string) => void;
  onOpenPrivacy: () => void;
  onOpenShare: () => void;
  onProtectAccount?: () => void;
}

export function ScorebookProfileView({
  lang,
  sport,
  onSelectSport,
  onOpenHistory,
  onOpenMatch,
  onOpenPrivacy,
  onOpenShare,
  onProtectAccount,
}: ScorebookProfileViewProps) {
  const { colors, isDark } = useTheme();
  const { fontScale, isTablet, horizontalPadding } = useResponsiveLayout();
  const isLargeText = fontScale >= 1.3;
  const statCols = isLargeText ? 1 : isTablet ? 3 : 2;
  const copy = GATE_COPY[lang];
  const activeData = GATE_SPORT_STATS[sport];

  return (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingHorizontal: horizontalPadding,
          maxWidth: 880,
          width: '100%',
          alignSelf: 'center',
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Bar */}
      <View style={styles.topHeader}>
        <Text variant="title1" style={{ flexShrink: 1 }}>
          {copy.myGame}
        </Text>
        <TactilePressable
          onPress={onOpenPrivacy}
          accessibilityRole="button"
          accessibilityLabel={copy.privacy}
          hapticFeedback="selection"
          style={[styles.iconPillBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <SlidersHorizontal size={18} color={colors.foreground} />
          <Text variant="subheadline" style={{ fontWeight: '600', marginLeft: 6 }}>
            {copy.privacy}
          </Text>
        </TactilePressable>
      </View>

      {/* Scorebook Header Identity */}
      <Card style={styles.identityCard}>
        <View style={styles.identityRow}>
          <View style={[styles.monogramCircle, { backgroundColor: colors.primary }]}>
            <Text variant="title3" color={colors.primaryForeground} style={{ fontWeight: '800' }}>
              AK
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="title2" style={{ fontWeight: '700' }}>
              {GATE_PROFILE.fullName}
            </Text>
            <Text variant="subheadline" color={colors.mutedForeground}>
              @{GATE_PROFILE.handle} · {GATE_PROFILE.city[lang]}
            </Text>
            <View style={styles.metaBadgeRow}>
              <CheckCircle2 size={14} color={colors.primary} />
              <Text
                variant="caption"
                color={colors.primary}
                style={{ fontWeight: '600', marginLeft: 4 }}
              >
                {GATE_PROFILE.memberSince[lang]}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.headerActionRow}>
          <TactilePressable
            onPress={onOpenShare}
            hapticFeedback="light"
            style={[
              styles.secondaryActionBtn,
              { flex: 1, borderColor: colors.border, backgroundColor: colors.muted },
            ]}
          >
            <Text variant="subheadline" style={{ fontWeight: '600' }}>
              {copy.shareCards}
            </Text>
          </TactilePressable>
          <TactilePressable
            onPress={onOpenHistory}
            hapticFeedback="light"
            style={[
              styles.secondaryActionBtn,
              { flex: 1, borderColor: colors.border, backgroundColor: colors.muted },
            ]}
          >
            <Text variant="subheadline" style={{ fontWeight: '600' }}>
              {copy.history}
            </Text>
          </TactilePressable>
        </View>
      </Card>

      {/* Sport Tabs (Cricket + Football + more) */}
      <View style={styles.sportTabsRow}>
        {(['cricket', 'football'] as const).map(sKey => {
          const active = sKey === sport;
          return (
            <TactilePressable
              key={sKey}
              onPress={() => onSelectSport(sKey)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              hapticFeedback="selection"
              scaleTo={MOTION.PRESS_SCALE_SUBTLE}
              style={[
                styles.sportTabPill,
                {
                  flex: 1,
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                variant="bodyBold"
                color={active ? colors.primaryForeground : colors.foreground}
              >
                {GATE_SPORT_STATS[sKey].sportLabel[lang]}
              </Text>
            </TactilePressable>
          );
        })}
      </View>

      {/* Bold Career Hero Band (ONLY bold point on the profile screen) */}
      <View
        style={[
          styles.heroPanel,
          {
            backgroundColor: isDark ? '#0B1329' : '#0F172A',
            borderColor: isDark ? '#1E293B' : '#0F172A',
          },
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="subheadline" color="#94A3B8">
              {activeData.heroMetricLabel[lang]}
            </Text>
            <Text variant="display" tabular color="#FFFFFF" style={styles.heroNumeral}>
              {activeData.heroMetricValue}
            </Text>
          </View>
          <View style={styles.heroRightMeta}>
            <Text variant="bodyBold" tabular color="#22C55E">
              {activeData.heroSecondary[lang]}
            </Text>
          </View>
        </View>

        <View style={styles.dividerDark} />

        {/* Restrained Wrapping Form Strip */}
        <View style={styles.formSection}>
          <Text variant="caption" color="#94A3B8" style={{ marginBottom: 6 }}>
            {copy.recentForm}
          </Text>
          <View style={styles.formPillsRow}>
            {activeData.form.map((res, idx) => {
              const isWin = res === 'W';
              const isDraw = res === 'D';
              const bg = isWin ? '#11833B' : isDraw ? '#D97706' : '#334155';
              return (
                <View key={idx} style={[styles.formPill, { backgroundColor: bg }]}>
                  <Text variant="subheadline" tabular color="#FFFFFF" style={{ fontWeight: '700' }}>
                    {res}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>

      {/* Scorebook Tabular Career Breakdown with Honest Coverage */}
      <View style={styles.sectionBlock}>
        <Text variant="title2" style={styles.sectionTitle}>
          {copy.breakdown}
        </Text>
        <Card style={styles.breakdownCard}>
          <View style={statCols === 1 ? styles.gridSingle : styles.gridTwo}>
            {activeData.stats.map((st, idx) => {
              const isTrailingSingle =
                statCols === 2 &&
                idx === activeData.stats.length - 1 &&
                activeData.stats.length % 2 === 1;
              const colWidth =
                statCols === 1 || isTrailingSingle ? '100%' : statCols === 3 ? '33.3333%' : '50%';
              return (
                <View
                  key={st.key}
                  style={[
                    styles.statCell,
                    {
                      width: colWidth,
                      borderColor: colors.border,
                      borderTopWidth: idx < statCols ? 0 : 1,
                      borderLeftWidth:
                        statCols > 1 && !isTrailingSingle && idx % statCols !== 0 ? 1 : 0,
                    },
                  ]}
                >
                  <Text variant="subheadline" color={colors.mutedForeground}>
                    {st.label[lang]}
                  </Text>
                  <Text variant="title1" tabular style={{ fontWeight: '800', marginTop: 2 }}>
                    {st.value}
                  </Text>
                  <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 2 }}>
                    {st.explanation[lang]}
                  </Text>
                  <Text
                    variant="caption"
                    color={colors.primary}
                    style={{ marginTop: 4, fontWeight: '600' }}
                  >
                    {copy.coverageLabel(st.coverage.counted, st.coverage.total)}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      </View>

      {/* Personal Bests */}
      <View style={styles.sectionBlock}>
        <Text variant="title2" style={styles.sectionTitle}>
          {copy.personalBests}
        </Text>
        <Card>
          {activeData.personalBests.map((pb, idx) => (
            <TactilePressable
              key={pb.id}
              onPress={() => onOpenMatch(pb.matchId)}
              scaleTo={MOTION.PRESS_SCALE_SUBTLE}
              style={[
                styles.pbRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
              ]}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyBold">{pb.label[lang]}</Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  {pb.context[lang]}
                </Text>
              </View>
              <View style={styles.pbRight}>
                <Text variant="title2" tabular color={colors.primary} style={{ fontWeight: '800' }}>
                  {pb.value}
                </Text>
                <ChevronRight size={16} color={colors.mutedForeground} style={{ marginLeft: 6 }} />
              </View>
            </TactilePressable>
          ))}
        </Card>
      </View>

      {/* Quiet Factual Achievements */}
      <View style={styles.sectionBlock}>
        <Text variant="title2" style={styles.sectionTitle}>
          {copy.achievements}
        </Text>
        <View style={styles.achievementsList}>
          {GATE_ACHIEVEMENTS.map(ach => (
            <Card key={ach.key} onPress={() => onOpenMatch(ach.matchId)} style={styles.achCard}>
              <View style={styles.achRow}>
                <View
                  style={[
                    styles.achIconBox,
                    { backgroundColor: colors.muted, borderColor: colors.border },
                  ]}
                >
                  <Award size={18} color={colors.foreground} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyBold">{ach.title[lang]}</Text>
                  <Text variant="caption" color={colors.mutedForeground}>
                    {ach.detail[lang]}
                  </Text>
                  <View style={styles.metaBadgeRow}>
                    <MapPin size={12} color={colors.mutedForeground} />
                    <Text
                      variant="caption"
                      color={colors.mutedForeground}
                      style={{ marginLeft: 4 }}
                    >
                      {ach.earnedLabel[lang]}
                    </Text>
                  </View>
                </View>
                <ChevronRight size={16} color={colors.mutedForeground} />
              </View>
            </Card>
          ))}
        </View>
      </View>

      {/* Full History Button */}
      <TactilePressable
        onPress={onOpenHistory}
        style={[styles.fullHistoryBtn, { backgroundColor: colors.primary }]}
      >
        <Text variant="bodyBold" color={colors.primaryForeground}>
          {copy.viewHistory}
        </Text>
        <ChevronRight size={18} color={colors.primaryForeground} />
      </TactilePressable>

      {/* Protect Your History (Account Linking Prompt) */}
      <Card style={styles.protectCard}>
        <View style={styles.protectRow}>
          <Shield size={20} color={colors.primary} style={{ marginTop: 2 }} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text variant="bodyBold">{copy.protectTitle}</Text>
            <Text variant="subheadline" color={colors.mutedForeground} style={{ marginTop: 2 }}>
              {copy.protectBody}
            </Text>
            <TactilePressable
              onPress={onProtectAccount}
              style={[styles.protectBtn, { borderColor: colors.primary }]}
            >
              <Text variant="subheadline" color={colors.primary} style={{ fontWeight: '700' }}>
                {copy.protectAction}
              </Text>
            </TactilePressable>
          </View>
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  iconPillBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  identityCard: {
    padding: 16,
    gap: 12,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  monogramCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    flexWrap: 'wrap',
  },
  headerActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  secondaryActionBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sportTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sportTabPill: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 9999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroPanel: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroNumeral: {
    fontSize: 38,
    lineHeight: 46,
    fontWeight: '900',
    marginTop: 2,
  },
  heroRightMeta: {
    paddingBottom: 4,
  },
  dividerDark: {
    height: 1,
    backgroundColor: 'rgba(148,163,184,0.22)',
    marginVertical: 14,
  },
  formSection: {},
  formPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  formPill: {
    minWidth: 32,
    minHeight: 32,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionBlock: {
    gap: 10,
  },
  sectionTitle: {
    fontWeight: '700',
  },
  breakdownCard: {
    padding: 0,
  },
  gridTwo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  gridSingle: {
    flexDirection: 'column',
  },
  statCell: {
    padding: 14,
  },
  statCellHalf: {
    width: '50%',
  },
  statCellFull: {
    width: '100%',
  },
  pbRow: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  pbRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  achievementsList: {
    gap: 8,
  },
  achCard: {
    padding: 12,
  },
  achRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  achIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullHistoryBtn: {
    minHeight: 48,
    borderRadius: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  protectCard: {
    padding: 14,
  },
  protectRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  protectBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
});
