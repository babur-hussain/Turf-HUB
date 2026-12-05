import React from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import {
  Screen,
  Text,
  Card,
  Button,
  useTheme,
  useTranslation,
  useAuth,
  useAppLock,
  haptic,
} from '@turfhub/mobile-core';
import {
  Globe,
  Sun,
  Moon,
  Building,
  CreditCard,
  Percent,
  Users,
  ChevronRight,
  Lock,
} from 'lucide-react-native';

export default function OwnerMoreScreen() {
  const { colors, isDark, setThemeMode } = useTheme();
  const { t, locale, setLocale } = useTranslation();
  const { signOut, activeTenantId } = useAuth();
  const { isLocked, lockNow } = useAppLock();

  const toggleLanguage = () => {
    haptic.selection();
    setLocale(locale === 'en' ? 'hi' : 'en');
  };

  const toggleTheme = () => {
    haptic.selection();
    setThemeMode(isDark ? 'light' : 'dark');
  };

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text variant="title2">Operations & Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        <Card style={styles.tenantCard}>
          <View style={styles.tenantHeader}>
            <View style={[styles.tenantIcon, { backgroundColor: colors.accent }]}>
              <Building size={24} color="#FFFFFF" />
            </View>
            <View style={styles.tenantInfo}>
              <Text variant="title3">Urban Sports Arena</Text>
              <Text variant="caption" color={colors.mutedForeground}>
                Tenant ID: {activeTenantId || 'tenant_blr_01'}
              </Text>
            </View>
          </View>
        </Card>

        <Text variant="subheadline" color={colors.mutedForeground} style={styles.sectionTitle}>
          Facility Controls
        </Text>

        <Card style={styles.menuCard}>
          <TouchableOpacity style={styles.menuRow}>
            <View style={styles.rowLeft}>
              <CreditCard size={20} color={colors.foreground} />
              <Text variant="body" style={styles.menuText}>
                Slot Pricing Rules
              </Text>
            </View>
            <ChevronRight size={18} color={colors.mutedForeground} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity style={styles.menuRow}>
            <View style={styles.rowLeft}>
              <Percent size={20} color={colors.foreground} />
              <Text variant="body" style={styles.menuText}>
                Promotions & Coupons
              </Text>
            </View>
            <ChevronRight size={18} color={colors.mutedForeground} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity style={styles.menuRow}>
            <View style={styles.rowLeft}>
              <Users size={20} color={colors.foreground} />
              <Text variant="body" style={styles.menuText}>
                Staff Roles & Permissions
              </Text>
            </View>
            <ChevronRight size={18} color={colors.mutedForeground} />
          </TouchableOpacity>
        </Card>

        <Text variant="subheadline" color={colors.mutedForeground} style={styles.sectionTitle}>
          App Security & Settings
        </Text>

        <Card style={styles.menuCard}>
          <TouchableOpacity style={styles.menuRow} onPress={toggleLanguage}>
            <View style={styles.rowLeft}>
              <Globe size={20} color={colors.foreground} />
              <Text variant="body" style={styles.menuText}>
                Language
              </Text>
            </View>
            <Text variant="bodyBold" color={colors.accent}>
              {locale === 'en' ? 'English (EN)' : 'हिन्दी (HI)'}
            </Text>
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity style={styles.menuRow} onPress={toggleTheme}>
            <View style={styles.rowLeft}>
              {isDark ? (
                <Moon size={20} color={colors.foreground} />
              ) : (
                <Sun size={20} color={colors.foreground} />
              )}
              <Text variant="body" style={styles.menuText}>
                Appearance
              </Text>
            </View>
            <Text variant="bodyBold" color={colors.accent}>
              {isDark ? 'Dark Mode' : 'Light Mode'}
            </Text>
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity style={styles.menuRow} onPress={() => lockNow()}>
            <View style={styles.rowLeft}>
              <Lock size={20} color={colors.foreground} />
              <Text variant="body" style={styles.menuText}>
                Lock App Now
              </Text>
            </View>
            <Text variant="caption" color={colors.mutedForeground}>
              Secured
            </Text>
          </TouchableOpacity>
        </Card>

        <Button
          title="Sign Out Staff"
          variant="outline"
          style={styles.signOutButton}
          onPress={async () => {
            haptic.warning();
            await signOut();
          }}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16 },
  container: { padding: 16, gap: 16 },
  tenantCard: { padding: 16 },
  tenantHeader: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  tenantIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tenantInfo: { flex: 1 },
  sectionTitle: { marginTop: 8, marginBottom: -4, fontWeight: '600' },
  menuCard: { paddingHorizontal: 16, paddingVertical: 6 },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    flexShrink: 1,
    marginRight: 12,
  },
  menuText: { fontWeight: '500' },
  divider: { height: 1 },
  signOutButton: { marginTop: 12 },
});
