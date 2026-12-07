import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import {
  Card,
  MOTION,
  TactilePressable,
  Text,
  translatePlural,
  useResponsiveLayout,
  useTheme,
} from '@turfhub/mobile-core';
import { CheckCircle2, Share2 } from 'lucide-react-native';
import {
  GATE_COPY,
  GATE_HISTORY_MATCHES,
  GATE_PROFILE,
  type GateLang,
} from './profile-gate-fixtures';

interface ShareCardPreviewSheetProps {
  lang: GateLang;
  initialMode?: 'performance' | 'result';
  initialFormat?: 'square' | 'story';
}

export function ShareCardPreviewSheet({
  lang,
  initialMode = 'performance',
  initialFormat = 'square',
}: ShareCardPreviewSheetProps) {
  const { colors, isDark } = useTheme();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const copy = GATE_COPY[lang];
  const match = GATE_HISTORY_MATCHES[0];

  const [mode, setMode] = useState<'performance' | 'result'>(initialMode);
  const [format, setFormat] = useState<'square' | 'story'>(initialFormat);
  const [hideVenue, setHideVenue] = useState(false);
  const [initialsOnly, setInitialsOnly] = useState(false);

  const playerLabel = initialsOnly ? GATE_PROFILE.initialsName : GATE_PROFILE.fullName;
  const locationLabel = hideVenue
    ? match.city[lang]
    : `${match.venueName[lang]}, ${match.city[lang]}`;
  const cardBg = isDark ? '#09111F' : '#F8FAFC';
  const cardInk = isDark ? '#F8FAFC' : '#0F172A';
  const cardMuted = isDark ? '#94A3B8' : '#475569';
  const borderCol = isDark ? '#1E293B' : '#CBD5E1';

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
      <Text variant="title1">{copy.sharePreviewTitle}</Text>

      {/* Mode & Format Pills */}
      <View style={styles.pillRow}>
        {(
          [
            { id: 'performance', label: copy.sharePerf },
            { id: 'result', label: copy.shareResult },
          ] as const
        ).map(m => (
          <TactilePressable
            key={m.id}
            hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
            hapticFeedback="selection"
            onPress={() => setMode(m.id)}
            style={[
              styles.pillBtn,
              {
                backgroundColor: mode === m.id ? colors.primary : colors.card,
                borderColor: mode === m.id ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              variant="subheadline"
              color={mode === m.id ? colors.primaryForeground : colors.foreground}
              style={{ fontWeight: '600' }}
            >
              {m.label}
            </Text>
          </TactilePressable>
        ))}
        {(
          [
            { id: 'square', label: copy.formatSquare },
            { id: 'story', label: copy.formatStory },
          ] as const
        ).map(f => (
          <TactilePressable
            key={f.id}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            hapticFeedback="selection"
            onPress={() => setFormat(f.id)}
            style={[
              styles.pillBtn,
              {
                backgroundColor: format === f.id ? colors.primary : colors.card,
                borderColor: format === f.id ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              variant="subheadline"
              color={format === f.id ? colors.primaryForeground : colors.foreground}
              style={{ fontWeight: '600' }}
            >
              {f.label}
            </Text>
          </TactilePressable>
        ))}
      </View>

      {/* Rendered Card Preview (Aspect-scaled faithfully) */}
      <View
        style={[
          styles.cardFrame,
          {
            backgroundColor: cardBg,
            borderColor: borderCol,
            width: '100%',
            maxWidth: format === 'story' ? 340 : 420,
            alignSelf: 'center',
            aspectRatio: format === 'story' ? 9 / 16 : 1,
          },
        ]}
      >
        {/* Top Team Colour Accent Bar */}
        <View style={[styles.teamAccentBar, { backgroundColor: match.teamColour }]} />

        <View style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <Text variant="caption" color={cardMuted} style={{ fontWeight: '700' }}>
              TurfHub Scorebook · {match.sportLabel[lang]}
            </Text>
            <Text variant="caption" color={cardMuted}>
              {locationLabel}
            </Text>
          </View>

          {mode === 'performance' ? (
            <View style={styles.perfMain}>
              <Text variant="title2" color={cardInk} style={{ fontWeight: '700' }}>
                {playerLabel}
              </Text>
              <Text
                variant="display"
                tabular
                color={isDark ? '#22C55E' : '#11833B'}
                style={styles.cardBigNum}
              >
                68* (31)
              </Text>
              <Text variant="title3" tabular color={cardInk} style={{ fontWeight: '600' }}>
                SR 219.3 · 1/18 (2.0 ov) · {translatePlural(lang, 'plurals.catches', 1)}
              </Text>
              {format === 'story' && (
                <View style={[styles.storyNoteBox, { borderColor: borderCol }]}>
                  <Text variant="subheadline" color={cardMuted}>
                    {match.highlights[0]?.[lang]}
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.perfMain}>
              <View style={styles.teamRow}>
                <View style={[styles.shortTag, { backgroundColor: match.teamColour }]}>
                  <Text variant="caption" color="#FFFFFF" style={{ fontWeight: '800' }}>
                    {match.teamShort}
                  </Text>
                </View>
                <Text
                  variant="title2"
                  tabular
                  color={cardInk}
                  style={{ fontWeight: '800', flex: 1 }}
                >
                  {match.teamName}
                </Text>
                <Text variant="title1" tabular color={cardInk} style={{ fontWeight: '900' }}>
                  {match.teamScoreText}
                </Text>
              </View>
              <View style={styles.teamRow}>
                <View style={[styles.shortTag, { backgroundColor: match.opponentColour }]}>
                  <Text variant="caption" color="#FFFFFF" style={{ fontWeight: '800' }}>
                    {match.opponentShort}
                  </Text>
                </View>
                <Text
                  variant="title3"
                  tabular
                  color={cardMuted}
                  style={{ fontWeight: '700', flex: 1 }}
                >
                  {match.opponentName}
                </Text>
                <Text variant="title2" tabular color={cardMuted} style={{ fontWeight: '700' }}>
                  {match.opponentScoreText}
                </Text>
              </View>
              <Text
                variant="title2"
                color={isDark ? '#22C55E' : '#11833B'}
                style={{ fontWeight: '800', marginTop: 8 }}
              >
                {match.resultLabel[lang]}
              </Text>
            </View>
          )}

          <View style={[styles.cardFooter, { borderTopColor: borderCol }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <CheckCircle2 size={14} color={isDark ? '#22C55E' : '#11833B'} />
              <Text
                variant="caption"
                color={cardMuted}
                style={{ marginLeft: 5, fontWeight: '600' }}
              >
                {copy.verifiedBadge}
              </Text>
            </View>
            <Text variant="caption" color={cardMuted}>
              {match.dateLabel[lang]}
            </Text>
          </View>
        </View>
      </View>

      {/* Pre-Share Privacy Toggles */}
      <Card>
        <View style={styles.toggleRow}>
          <Text variant="subheadline" style={{ flex: 1, paddingRight: 10 }}>
            {copy.hideVenueToggle}
          </Text>
          <Switch value={hideVenue} onValueChange={setHideVenue} />
        </View>
        <View style={[styles.toggleRow, { borderTopWidth: 1, borderTopColor: colors.border }]}>
          <Text variant="subheadline" style={{ flex: 1, paddingRight: 10 }}>
            {copy.initialsOnlyToggle}
          </Text>
          <Switch value={initialsOnly} onValueChange={setInitialsOnly} />
        </View>
      </Card>

      <TactilePressable
        hapticFeedback="medium"
        style={[styles.shareBtn, { backgroundColor: colors.primary }]}
      >
        <Share2 size={18} color={colors.primaryForeground} style={{ marginRight: 8 }} />
        <Text variant="bodyBold" color={colors.primaryForeground}>
          {copy.sharePerfCard}
        </Text>
      </TactilePressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pillBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 9999,
    borderWidth: 1,
    justifyContent: 'center',
  },
  cardFrame: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  teamAccentBar: { height: 10, width: '100%' },
  cardBody: {
    flex: 1,
    padding: 18,
    justifyContent: 'space-between',
    gap: 18,
  },
  cardHeader: { gap: 2 },
  perfMain: { gap: 8 },
  cardBigNum: { fontSize: 40, lineHeight: 48, fontWeight: '900' },
  storyNoteBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shortTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  cardFooter: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  toggleRow: {
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shareBtn: {
    minHeight: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
