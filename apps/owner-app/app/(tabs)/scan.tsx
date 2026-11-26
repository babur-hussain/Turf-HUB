import React, { useState } from 'react';
import { View, StyleSheet, TextInput, Alert, ActivityIndicator } from 'react-native';
import { Screen, Text, Card, Button, useTheme, useTranslation, mobileApi, haptic } from '@turfhub/mobile-core';
import { QrCode, Search } from 'lucide-react-native';
import { useRouter } from 'expo-router';

export default function OwnerScanScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();

  const [bookingCode, setBookingCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  const handleVerifyCode = async () => {
    const cleanCode = bookingCode.trim().toUpperCase();
    if (!cleanCode) {
      Alert.alert('Booking Code Required', 'Please enter a valid booking code to verify.');
      return;
    }

    setVerifying(true);
    haptic.selection();

    try {
      // Find the booking by code
      const res = await mobileApi.get<{ data: any[] }>(`/v1/owner/bookings?search=${encodeURIComponent(cleanCode)}`);
      const matched = res?.data?.[0];

      if (!matched) {
        throw new Error(`No booking found matching code "${cleanCode}".`);
      }

      haptic.success();
      router.push(`/bookings/${matched.id || matched._id}` as any);
    } catch (err: any) {
      haptic.error();
      Alert.alert('Verification Failed', err?.message || 'Could not find booking.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text variant="title2">Player Check-In</Text>
        <Text variant="caption" color={colors.mutedForeground}>
          Scan player match QR code or enter booking reference to verify attendance
        </Text>
      </View>

      <View style={styles.scannerWrapper}>
        <View style={[styles.viewfinder, { borderColor: colors.accent, backgroundColor: colors.muted }]}>
          <QrCode size={90} color={colors.accent} />
          <Text variant="subheadline" style={styles.viewfinderText}>
            Align Player QR Pass Inside Frame
          </Text>
        </View>

        <Card style={styles.infoCard}>
          <Text variant="title3">Manual Code Verification</Text>
          <Text variant="caption" color={colors.mutedForeground} style={{ marginTop: 4 }}>
            Enter the player's booking reference code (e.g. TH-1082) to look up details and mark check-in.
          </Text>

          <View style={[styles.searchBox, { borderColor: colors.border, backgroundColor: colors.background }]}>
            <Search size={18} color={colors.mutedForeground} />
            <TextInput
              placeholder="Enter Booking Code (e.g. TH-1234)"
              placeholderTextColor={colors.mutedForeground}
              value={bookingCode}
              onChangeText={setBookingCode}
              autoCapitalize="characters"
              style={[styles.input, { color: colors.foreground }]}
            />
          </View>

          <Button
            title={verifying ? 'Verifying...' : 'Look Up & Check In'}
            variant="primary"
            loading={verifying}
            style={{ marginTop: 12 }}
            onPress={handleVerifyCode}
          />
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16 },
  scannerWrapper: { flex: 1, padding: 16, alignItems: 'center', justifyContent: 'space-between' },
  viewfinder: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  viewfinderText: { marginTop: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 20 },
  infoCard: { width: '100%', padding: 16, marginBottom: 16 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 44,
    marginTop: 12,
    gap: 8,
  },
  input: { flex: 1, fontSize: 15, fontWeight: '600' },
});
