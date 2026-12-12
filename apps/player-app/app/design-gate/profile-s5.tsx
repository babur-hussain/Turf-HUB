import React, { useEffect, useState } from 'react';
import { LogBox, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Screen, Text, useTheme, useTranslation } from '@turfhub/mobile-core';
import { useLocalSearchParams } from 'expo-router';
import { ScorebookProfileView } from '../../components/scorebook/ScorebookProfileView';
import {
  HistoryMatchDetailView,
  MatchHistoryListView,
} from '../../components/scorebook/MatchHistoryViews';
import { ClaimSheetView } from '../../components/scorebook/ClaimSheetView';
import { ShareCardPreviewSheet } from '../../components/scorebook/ShareCardPreviewSheet';
import { PrivacySettingsView } from '../../components/scorebook/PrivacySettingsView';
import {
  GATE_HISTORY_MATCHES,
  type GateLang,
  type GateSport,
  type GateTheme,
} from '../../components/scorebook/profile-gate-fixtures';

type GateScreenKey = 'profile' | 'history' | 'detail' | 'claim' | 'share' | 'privacy';

export default function ProfileDesignGateScreen() {
  if (!__DEV__) {
    return null;
  }

  const params = useLocalSearchParams<{
    screen?: string;
    sport?: string;
    theme?: string;
    lang?: string;
    capture?: string;
  }>();

  const { colors, isDark, setThemeMode } = useTheme();
  const { locale, setLocale } = useTranslation();

  const [screen, setScreen] = useState<GateScreenKey>(
    (params.screen as GateScreenKey) || 'profile',
  );
  const [sport, setSport] = useState<GateSport>(
    params.sport === 'football' ? 'football' : 'cricket',
  );
  const [selectedMatchId, setSelectedMatchId] = useState(GATE_HISTORY_MATCHES[0].matchId);
  const hideSwitcher = params.capture === '1';

  useEffect(() => {
    if (hideSwitcher) {
      LogBox.ignoreAllLogs(true);
    }
  }, [hideSwitcher]);

  useEffect(() => {
    if (params.screen) setScreen(params.screen as GateScreenKey);
  }, [params.screen]);

  useEffect(() => {
    if (params.sport === 'football' || params.sport === 'cricket') setSport(params.sport);
  }, [params.sport]);

  useEffect(() => {
    if (params.theme === 'dark' || params.theme === 'light') {
      setThemeMode(params.theme as GateTheme);
    }
  }, [params.theme, setThemeMode]);

  useEffect(() => {
    if (params.lang === 'hi' || params.lang === 'en') {
      setLocale(params.lang as GateLang);
    }
  }, [params.lang, setLocale]);

  const lang: GateLang = locale === 'hi' ? 'hi' : 'en';
  const activeMatch =
    GATE_HISTORY_MATCHES.find(m => m.matchId === selectedMatchId) || GATE_HISTORY_MATCHES[0];

  return (
    <Screen edges={['top', 'bottom']} style={{ backgroundColor: colors.background }}>
      {!hideSwitcher && (
        <View
          style={[
            styles.devBar,
            { borderBottomColor: colors.border, backgroundColor: colors.card },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.devBarInner}
          >
            {(['profile', 'history', 'detail', 'claim', 'share', 'privacy'] as const).map(s => (
              <TouchableOpacity
                key={s}
                onPress={() => setScreen(s)}
                style={[
                  styles.devChip,
                  {
                    backgroundColor: screen === s ? colors.primary : colors.muted,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  variant="caption"
                  color={screen === s ? colors.primaryForeground : colors.foreground}
                  style={{ fontWeight: '700' }}
                >
                  {s}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              onPress={() => setLocale(lang === 'en' ? 'hi' : 'en')}
              style={[
                styles.devChip,
                { borderColor: colors.border, backgroundColor: colors.muted },
              ]}
            >
              <Text variant="caption" style={{ fontWeight: '700' }}>
                {lang.toUpperCase()}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setThemeMode(isDark ? 'light' : 'dark')}
              style={[
                styles.devChip,
                { borderColor: colors.border, backgroundColor: colors.muted },
              ]}
            >
              <Text variant="caption" style={{ fontWeight: '700' }}>
                {isDark ? 'Dark' : 'Light'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}

      {screen === 'profile' && (
        <ScorebookProfileView
          lang={lang}
          sport={sport}
          onSelectSport={setSport}
          onOpenHistory={() => setScreen('history')}
          onOpenMatch={id => {
            setSelectedMatchId(id);
            setScreen('detail');
          }}
          onOpenPrivacy={() => setScreen('privacy')}
          onOpenShare={() => setScreen('share')}
        />
      )}
      {screen === 'history' && (
        <MatchHistoryListView
          lang={lang}
          onBack={() => setScreen('profile')}
          onSelectMatch={id => {
            setSelectedMatchId(id);
            setScreen('detail');
          }}
        />
      )}
      {screen === 'detail' && (
        <HistoryMatchDetailView
          lang={lang}
          match={activeMatch}
          onBack={() => setScreen('history')}
          onShare={() => setScreen('share')}
        />
      )}
      {screen === 'claim' && (
        <ClaimSheetView
          lang={lang}
          onConfirm={() => setScreen('profile')}
          onDecline={() => setScreen('profile')}
        />
      )}
      {screen === 'share' && <ShareCardPreviewSheet lang={lang} />}
      {screen === 'privacy' && <PrivacySettingsView lang={lang} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  devBar: { borderBottomWidth: 1, paddingVertical: 8 },
  devBarInner: { paddingHorizontal: 12, gap: 6, flexDirection: 'row' },
  devChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9999,
    borderWidth: 1,
  },
});
