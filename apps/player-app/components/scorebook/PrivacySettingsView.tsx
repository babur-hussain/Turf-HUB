import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import {
  Card,
  MOTION,
  TactilePressable,
  Text,
  useResponsiveLayout,
  useTheme,
} from '@turfhub/mobile-core';
import { Download, EyeOff, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react-native';
import { GATE_COPY, GATE_PROFILE, type GateLang } from './profile-gate-fixtures';

interface PrivacySettingsViewProps {
  lang: GateLang;
}

export function PrivacySettingsView({ lang }: PrivacySettingsViewProps) {
  const { colors, isDark } = useTheme();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const dangerText = isDark ? '#F87171' : colors.destructive;
  const copy = GATE_COPY[lang];

  const [visibility, setVisibility] = useState<'PRIVATE' | 'LINK' | 'PUBLIC'>('PRIVATE');
  const [handle, setHandle] = useState(GATE_PROFILE.handle);
  const [nameMode, setNameMode] = useState<'FULL' | 'FIRST_INITIAL'>('FIRST_INITIAL');
  const [showSports, setShowSports] = useState(true);
  const [showAchievements, setShowAchievements] = useState(true);
  const [showVenues, setShowVenues] = useState(true);
  const [shareCardsEnabled, setShareCardsEnabled] = useState(true);
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(false);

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
      <Text variant="title1">{copy.privacyHeading}</Text>

      {/* Visibility Choice */}
      <View style={styles.section}>
        <Text variant="title3" style={{ fontWeight: '700' }}>
          {copy.visibilityTitle}
        </Text>
        <Card>
          {(
            [
              { id: 'PRIVATE', label: copy.visPrivate },
              { id: 'LINK', label: copy.visLink },
              { id: 'PUBLIC', label: copy.visPublic },
            ] as const
          ).map((opt, idx) => {
            const selected = visibility === opt.id;
            return (
              <TactilePressable
                key={opt.id}
                hapticFeedback="selection"
                scaleTo={MOTION.PRESS_SCALE_SUBTLE}
                onPress={() => setVisibility(opt.id)}
                style={[
                  styles.radioRow,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                ]}
              >
                <View
                  style={[
                    styles.radioDot,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primary : 'transparent',
                    },
                  ]}
                />
                <Text variant="body" style={{ flex: 1, marginLeft: 12 }}>
                  {opt.label}
                </Text>
              </TactilePressable>
            );
          })}
        </Card>
      </View>

      {/* Handle & Secret Link */}
      <Card style={styles.blockCard}>
        <Text variant="caption" color={colors.mutedForeground}>
          {copy.handleLabel}
        </Text>
        <TextInput
          value={handle}
          onChangeText={setHandle}
          autoCapitalize="none"
          style={[
            styles.inputBox,
            {
              color: colors.foreground,
              borderColor: colors.border,
              backgroundColor: colors.background,
            },
          ]}
        />
        <TactilePressable
          hapticFeedback="light"
          style={[
            styles.inlineAction,
            { borderColor: colors.border, backgroundColor: colors.muted },
          ]}
        >
          <RefreshCw size={15} color={colors.foreground} style={{ marginRight: 8 }} />
          <Text variant="subheadline" style={{ fontWeight: '600' }}>
            {copy.rotateLink}
          </Text>
        </TactilePressable>

        <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 6 }}>
          {copy.displayAs}
        </Text>
        <View style={styles.chipRow}>
          {(
            [
              { id: 'FULL', label: GATE_PROFILE.fullName },
              { id: 'FIRST_INITIAL', label: GATE_PROFILE.initialsName },
            ] as const
          ).map(opt => (
            <TactilePressable
              key={opt.id}
              hapticFeedback="selection"
              hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
              onPress={() => setNameMode(opt.id)}
              style={[
                styles.nameChip,
                {
                  backgroundColor: nameMode === opt.id ? colors.primary : colors.muted,
                  borderColor: nameMode === opt.id ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                variant="subheadline"
                color={nameMode === opt.id ? colors.primaryForeground : colors.foreground}
                style={{ fontWeight: '600' }}
              >
                {opt.label}
              </Text>
            </TactilePressable>
          ))}
        </View>
      </Card>

      {/* Shown Sections */}
      <View style={styles.section}>
        <Text variant="title3" style={{ fontWeight: '700' }}>
          {copy.shownSections}
        </Text>
        <Card>
          {[
            { label: copy.toggleSports, val: showSports, set: setShowSports },
            { label: copy.toggleAchievements, val: showAchievements, set: setShowAchievements },
            { label: copy.toggleVenues, val: showVenues, set: setShowVenues },
            { label: copy.toggleShareCards, val: shareCardsEnabled, set: setShareCardsEnabled },
            { label: copy.toggleLeaderboard, val: leaderboardOptIn, set: setLeaderboardOptIn },
          ].map((item, idx) => (
            <View
              key={idx}
              style={[
                styles.toggleRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
              ]}
            >
              <Text variant="body" style={{ flex: 1, paddingRight: 12 }}>
                {item.label}
              </Text>
              <Switch
                value={item.val}
                onValueChange={item.set}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>
          ))}
        </Card>
      </View>

      {/* Child / Minor Safeguard Explanation */}
      <Card style={[styles.minorCard, { backgroundColor: colors.muted }]}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <ShieldAlert size={18} color={colors.accent} style={{ marginTop: 2 }} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text variant="bodyBold">{copy.minorNoticeTitle}</Text>
            <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
              {copy.minorNoticeBody}
            </Text>
          </View>
        </View>
      </Card>

      {/* Account Controls */}
      <View style={styles.dangerCol}>
        <TactilePressable
          scaleTo={MOTION.PRESS_SCALE_SUBTLE}
          style={[
            styles.accountRowBtn,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <EyeOff size={16} color={colors.foreground} style={{ marginRight: 10 }} />
          <Text variant="subheadline" style={{ fontWeight: '600', flex: 1 }}>
            {copy.hideAllMatches}
          </Text>
        </TactilePressable>
        <TactilePressable
          scaleTo={MOTION.PRESS_SCALE_SUBTLE}
          style={[
            styles.accountRowBtn,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Download size={16} color={colors.foreground} style={{ marginRight: 10 }} />
          <Text variant="subheadline" style={{ fontWeight: '600', flex: 1 }}>
            {copy.exportData}
          </Text>
        </TactilePressable>
        <TactilePressable
          scaleTo={MOTION.PRESS_SCALE_SUBTLE}
          style={[styles.accountRowBtn, { backgroundColor: colors.card, borderColor: dangerText }]}
        >
          <Trash2 size={16} color={dangerText} style={{ marginRight: 10 }} />
          <Text variant="subheadline" color={dangerText} style={{ fontWeight: '600', flex: 1 }}>
            {copy.deleteAccount}
          </Text>
        </TactilePressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 40, gap: 16 },
  section: { gap: 8 },
  radioRow: {
    padding: 14,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
  },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
  },
  blockCard: { padding: 14, gap: 8 },
  inputBox: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: '600',
  },
  inlineAction: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  nameChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  toggleRow: {
    padding: 14,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  minorCard: { padding: 14 },
  dangerCol: { gap: 8 },
  accountRowBtn: {
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
});
