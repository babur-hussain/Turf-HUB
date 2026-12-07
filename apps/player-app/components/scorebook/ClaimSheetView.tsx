import React, { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import {
  Card,
  MOTION,
  TactilePressable,
  Text,
  useResponsiveLayout,
  useTheme,
} from '@turfhub/mobile-core';
import { Check, Info, UserCheck, X } from 'lucide-react-native';
import { GATE_CLAIM_PREVIEW, GATE_COPY, type GateLang } from './profile-gate-fixtures';

interface ClaimSheetViewProps {
  lang: GateLang;
  onConfirm?: () => void;
  onDecline?: () => void;
}

export function ClaimSheetView({ lang, onConfirm, onDecline }: ClaimSheetViewProps) {
  const { colors, isDark } = useTheme();
  const { horizontalPadding, readableMaxWidth } = useResponsiveLayout();
  const dangerText = isDark ? '#F87171' : colors.destructive;
  const copy = GATE_COPY[lang];
  const [codeInput, setCodeInput] = useState(GATE_CLAIM_PREVIEW.code);
  const [claimed, setClaimed] = useState(false);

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
      <View style={styles.sheetTop}>
        <Text variant="title2" style={{ flex: 1 }}>
          {copy.claimHeading}
        </Text>
        <TactilePressable
          onPress={onDecline}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
          hapticFeedback="light"
          style={[styles.closeCircle, { backgroundColor: colors.muted }]}
        >
          <X size={18} color={colors.foreground} />
        </TactilePressable>
      </View>

      {/* Manual Code Input Fallback */}
      <Card style={styles.codeCard}>
        <Text variant="caption" color={colors.mutedForeground}>
          {copy.claimCodePlaceholder}
        </Text>
        <TextInput
          value={codeInput}
          onChangeText={setCodeInput}
          autoCapitalize="characters"
          maxLength={12}
          style={[
            styles.codeInput,
            {
              color: colors.foreground,
              borderColor: colors.border,
              backgroundColor: colors.background,
            },
          ]}
          placeholder={copy.claimCodePlaceholder}
          placeholderTextColor={colors.mutedForeground}
        />
      </Card>

      {/* Non-Consuming Match Preview */}
      <Card style={styles.previewCard}>
        <Text variant="subheadline" color={colors.primary} style={{ fontWeight: '700' }}>
          {GATE_CLAIM_PREVIEW.sportLabel[lang]}
        </Text>
        <Text variant="title3" style={{ marginTop: 4 }}>
          {GATE_CLAIM_PREVIEW.teamsSummary}
        </Text>
        <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
          {GATE_CLAIM_PREVIEW.venueName[lang]} · {GATE_CLAIM_PREVIEW.dateLabel[lang]}
        </Text>

        <View
          style={[styles.slotBox, { backgroundColor: colors.muted, borderColor: colors.border }]}
        >
          <UserCheck size={18} color={colors.primary} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text variant="bodyBold">{GATE_CLAIM_PREVIEW.slotLabel}</Text>
            <Text variant="caption" color={colors.mutedForeground}>
              {GATE_CLAIM_PREVIEW.slotTeam}
            </Text>
          </View>
        </View>
      </Card>

      {/* Explicit Consent Notice */}
      <View
        style={[styles.noticeBanner, { backgroundColor: colors.muted, borderColor: colors.border }]}
      >
        <Info size={18} color={colors.primary} style={{ marginTop: 2 }} />
        <Text variant="subheadline" style={{ flex: 1, marginLeft: 10 }}>
          {copy.claimConsentInfo}
        </Text>
      </View>

      {/* Confirm & Decline Actions */}
      <View style={styles.actions}>
        <TactilePressable
          onPress={() => {
            setClaimed(true);
            onConfirm?.();
          }}
          hapticFeedback="medium"
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
        >
          <Check size={18} color={colors.primaryForeground} style={{ marginRight: 8 }} />
          <Text variant="bodyBold" color={colors.primaryForeground}>
            {claimed ? 'Added ✓' : copy.claimConfirm}
          </Text>
        </TactilePressable>

        <TactilePressable
          onPress={onDecline}
          hapticFeedback="light"
          style={[
            styles.secondaryBtn,
            { borderColor: colors.border, backgroundColor: colors.card },
          ]}
        >
          <Text variant="subheadline" color={dangerText} style={{ fontWeight: '600' }}>
            {copy.claimDecline}
          </Text>
        </TactilePressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  closeCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCard: { padding: 12, gap: 6 },
  codeInput: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  previewCard: { padding: 16 },
  slotBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  noticeBanner: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  actions: { gap: 10, marginTop: 4 },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
