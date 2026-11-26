import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Screen, Text, Card, StatusBadge, MoneyText, useTheme, useTranslation, haptic } from '@turfhub/mobile-core';
import { useRouter } from 'expo-router';
import { Clock } from 'lucide-react-native';

export default function OwnerBookingsScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const [filter, setFilter] = useState<'all' | 'confirmed' | 'checked_in'>('all');

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text variant="title2">Reservations Ledger</Text>
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterChip, filter === 'all' && { backgroundColor: colors.accent }]}
            onPress={() => {
              haptic.selection();
              setFilter('all');
            }}
          >
            <Text variant="caption" style={[styles.chipText, filter === 'all' && styles.activeChipText]}>
              All Bookings
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterChip, filter === 'confirmed' && { backgroundColor: colors.accent }]}
            onPress={() => {
              haptic.selection();
              setFilter('confirmed');
            }}
          >
            <Text variant="caption" style={[styles.chipText, filter === 'confirmed' && styles.activeChipText]}>
              Confirmed
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <Card style={styles.bookingCard} onPress={() => router.push('/bookings/bk-1082' as any)}>
          <View style={styles.topRow}>
            <StatusBadge status="CONFIRMED" />
            <MoneyText paise={140000} variant="bodyBold" />
          </View>
          <Text variant="title3" style={styles.customerName}>Rahul Sharma</Text>
          <Text variant="subheadline" color={colors.mutedForeground}>Court 1 • Box Cricket</Text>
          <View style={styles.metaRow}>
            <Clock size={14} color={colors.mutedForeground} />
            <Text variant="caption" color={colors.mutedForeground}>Today 07:00 PM - 08:00 PM</Text>
          </View>
        </Card>

        <Card style={styles.bookingCard} onPress={() => router.push('/bookings/bk-1081' as any)}>
          <View style={styles.topRow}>
            <StatusBadge status="CHECKED_IN" />
            <MoneyText paise={200000} variant="bodyBold" />
          </View>
          <Text variant="title3" style={styles.customerName}>Vikram Malhotra</Text>
          <Text variant="subheadline" color={colors.mutedForeground}>Court 2 • Football 7v7</Text>
          <View style={styles.metaRow}>
            <Clock size={14} color={colors.mutedForeground} />
            <Text variant="caption" color={colors.mutedForeground}>Today 06:00 PM - 07:00 PM</Text>
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16 },
  filterRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#E2E8F0' },
  chipText: { fontWeight: '600', color: '#475569' },
  activeChipText: { color: '#FFFFFF' },
  list: { padding: 16, gap: 12 },
  bookingCard: { padding: 16 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  customerName: { marginTop: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 4 },
});
