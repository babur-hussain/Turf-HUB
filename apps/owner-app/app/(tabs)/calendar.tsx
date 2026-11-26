import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Screen, Text, Card, useTheme, useTranslation, haptic } from '@turfhub/mobile-core';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

export default function CalendarScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [selectedDate, setSelectedDate] = useState('Today, 24 Nov');

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text variant="title2">Court Schedule</Text>
        <View style={styles.dateSelector}>
          <TouchableOpacity onPress={() => haptic.selection()}>
            <ChevronLeft size={20} color={colors.foreground} />
          </TouchableOpacity>
          <Text variant="title3">{selectedDate}</Text>
          <TouchableOpacity onPress={() => haptic.selection()}>
            <ChevronRight size={20} color={colors.foreground} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        <Card style={styles.courtCard}>
          <Text variant="title3" style={styles.courtTitle}>Court 1 (Box Cricket)</Text>
          <View style={styles.grid}>
            <View style={[styles.slotItem, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}>
              <Text variant="caption" style={styles.slotTime}>06:00 PM</Text>
              <Text variant="caption" style={styles.slotStatus}>Booked</Text>
            </View>
            <View style={[styles.slotItem, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}>
              <Text variant="caption" style={styles.slotTime}>07:00 PM</Text>
              <Text variant="caption" style={styles.slotStatus}>Booked</Text>
            </View>
            <View style={[styles.slotItem, { backgroundColor: colors.muted, borderColor: colors.border }]}>
              <Text variant="caption" style={styles.slotTime}>08:00 PM</Text>
              <Text variant="caption" color={colors.mutedForeground}>Available</Text>
            </View>
            <View style={[styles.slotItem, { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' }]}>
              <Text variant="caption" style={styles.slotTime}>09:00 PM</Text>
              <Text variant="caption" style={{ color: '#991B1B' }}>Blocked</Text>
            </View>
          </View>
        </Card>

        <Card style={styles.courtCard}>
          <Text variant="title3" style={styles.courtTitle}>Court 2 (Football 7v7)</Text>
          <View style={styles.grid}>
            <View style={[styles.slotItem, { backgroundColor: colors.muted, borderColor: colors.border }]}>
              <Text variant="caption" style={styles.slotTime}>06:00 PM</Text>
              <Text variant="caption" color={colors.mutedForeground}>Available</Text>
            </View>
            <View style={[styles.slotItem, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}>
              <Text variant="caption" style={styles.slotTime}>07:00 PM</Text>
              <Text variant="caption" style={styles.slotStatus}>Booked</Text>
            </View>
            <View style={[styles.slotItem, { backgroundColor: colors.muted, borderColor: colors.border }]}>
              <Text variant="caption" style={styles.slotTime}>08:00 PM</Text>
              <Text variant="caption" color={colors.mutedForeground}>Available</Text>
            </View>
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: 16 },
  dateSelector: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  container: { padding: 16, gap: 16 },
  courtCard: { padding: 16 },
  courtTitle: { marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  slotItem: { width: '47%', padding: 12, borderRadius: 10, borderWidth: 1 },
  slotTime: { fontWeight: '700' },
  slotStatus: { color: '#166534', fontWeight: '500', marginTop: 2 },
});
