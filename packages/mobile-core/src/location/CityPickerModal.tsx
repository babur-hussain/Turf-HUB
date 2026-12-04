import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  TextInput,
  ActivityIndicator,
  Alert,
  Keyboard,
} from 'react-native';
import { useCity } from './city-context';
import { useTheme } from '../theme';
import { Text } from '../ui/Text';
import { Badge } from '../ui/Badge';
import { BottomSheet } from '../ui/BottomSheet';
import { TactilePressable } from '../ui/TactilePressable';
import { MOTION } from '../utils/motion';
import { MapPin, X, Search, Navigation, Check, Building2 } from 'lucide-react-native';

export function CityPickerModal() {
  const { colors } = useTheme();
  const {
    selectedCity,
    isDetecting,
    availableCities,
    liveCities,
    isPickerOpen,
    setCity,
    autoDetectCity,
    closeCityPicker,
  } = useCity();

  const [search, setSearch] = useState('');

  const filteredCities = useMemo(() => {
    if (!search.trim()) return availableCities;
    const q = search.trim().toLowerCase();
    return availableCities.filter(c => c.toLowerCase().includes(q));
  }, [availableCities, search]);

  const handleClose = useCallback(() => {
    Keyboard.dismiss();
    setSearch('');
    closeCityPicker();
  }, [closeCityPicker]);

  const handleSelectCity = useCallback(
    async (city: string) => {
      Keyboard.dismiss();
      await setCity(city);
      setSearch('');
      closeCityPicker();
    },
    [setCity, closeCityPicker],
  );

  const handleAutoDetect = useCallback(async () => {
    Keyboard.dismiss();
    const result = await autoDetectCity();
    if (result.success && result.city) {
      setSearch('');
      closeCityPicker();
    } else {
      Alert.alert(
        'Location Not Detected',
        'Could not automatically determine your city. Please grant location access or pick your city from the list.',
      );
    }
  }, [autoDetectCity, closeCityPicker]);

  const trimmedSearch = search.trim();
  const hasCustomCityOption =
    trimmedSearch.length > 0 &&
    !filteredCities.some(c => c.toLowerCase() === trimmedSearch.toLowerCase());

  const listData = useMemo(() => {
    if (hasCustomCityOption) {
      return [`__CUSTOM__:${trimmedSearch}`, ...filteredCities];
    }
    return filteredCities;
  }, [hasCustomCityOption, trimmedSearch, filteredCities]);

  const renderCityItem = useCallback(
    ({ item }: { item: string }) => {
      if (item.startsWith('__CUSTOM__:')) {
        const customRaw = item.slice('__CUSTOM__:'.length);
        const formattedCustom = customRaw.replace(/\b\w/g, l => l.toUpperCase());
        return (
          <TactilePressable
            onPress={() => handleSelectCity(formattedCustom)}
            scaleTo={MOTION.PRESS_SCALE_SUBTLE}
            hapticFeedback="selection"
            style={[
              styles.cityRow,
              {
                borderBottomColor: colors.border,
                backgroundColor: 'rgba(22, 163, 74, 0.08)',
              },
            ]}
          >
            <View style={styles.cityInfo}>
              <MapPin size={16} color={colors.primary} />
              <Text variant="bodyBold" style={[styles.cityNameText, { color: colors.primary }]}>
                Select &quot;{customRaw}&quot;
              </Text>
              <Badge label="Pick this city" variant="outline" />
            </View>
            <Check size={18} color={colors.primary} />
          </TactilePressable>
        );
      }

      const isSelected = selectedCity.toLowerCase() === item.toLowerCase();
      const hasLiveVenues = liveCities.some(lc => lc.toLowerCase() === item.toLowerCase());

      return (
        <TactilePressable
          onPress={() => handleSelectCity(item)}
          scaleTo={MOTION.PRESS_SCALE_SUBTLE}
          hapticFeedback="selection"
          style={[
            styles.cityRow,
            {
              borderBottomColor: colors.border,
              backgroundColor: isSelected ? 'rgba(22, 163, 74, 0.06)' : 'transparent',
            },
          ]}
        >
          <View style={styles.cityInfo}>
            <Building2 size={16} color={isSelected ? colors.primary : colors.mutedForeground} />
            <Text
              variant="body"
              style={[
                styles.cityNameText,
                isSelected && { fontWeight: '700', color: colors.primary },
              ]}
            >
              {item}
            </Text>
            {hasLiveVenues && <Badge label="Live Turfs" variant="success" />}
          </View>

          {isSelected && <Check size={18} color={colors.primary} />}
        </TactilePressable>
      );
    },
    [selectedCity, liveCities, colors, handleSelectCity],
  );

  return (
    <BottomSheet visible={isPickerOpen} onClose={handleClose} maxHeightRatio={0.85}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <MapPin size={20} color={colors.primary} />
          <Text variant="title2" style={{ marginLeft: 8 }}>
            Select Your City
          </Text>
        </View>
        <TactilePressable
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Close city picker"
          hapticFeedback="light"
          style={[styles.closeBtn, { backgroundColor: colors.muted }]}
        >
          <X size={18} color={colors.foreground} />
        </TactilePressable>
      </View>

      {/* Search Box */}
      <View
        style={[
          styles.searchBox,
          { borderColor: colors.border, backgroundColor: colors.background },
        ]}
      >
        <Search size={18} color={colors.mutedForeground} />
        <TextInput
          placeholder="Search city name..."
          placeholderTextColor={colors.mutedForeground}
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          style={[styles.searchInput, { color: colors.foreground }]}
        />
        {search.length > 0 && (
          <TactilePressable
            onPress={() => setSearch('')}
            hitSlop={MOTION.MIN_TOUCH_HIT_SLOP}
            hapticFeedback="selection"
            style={[styles.clearBtn, { backgroundColor: colors.muted }]}
          >
            <X size={14} color={colors.mutedForeground} />
          </TactilePressable>
        )}
      </View>

      {/* Virtualized Cities List */}
      <FlatList
        data={listData}
        keyExtractor={item => item}
        renderItem={renderCityItem}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={true}
        initialNumToRender={14}
        maxToRenderPerBatch={12}
        windowSize={5}
        style={styles.cityScrollView}
        contentContainerStyle={styles.cityList}
        ListHeaderComponent={
          !trimmedSearch ? (
            <TactilePressable
              style={[
                styles.gpsButton,
                { borderColor: colors.primary, backgroundColor: 'rgba(22, 163, 74, 0.08)' },
              ]}
              disabled={isDetecting}
              hapticFeedback="selection"
              onPress={handleAutoDetect}
            >
              {isDetecting ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Navigation size={18} color={colors.primary} />
              )}
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text variant="bodyBold" color={colors.primary}>
                  {isDetecting ? 'Detecting your GPS location...' : 'Use Current Location'}
                </Text>
                <Text variant="caption" color={colors.mutedForeground}>
                  Auto-select city based on your device position
                </Text>
              </View>
            </TactilePressable>
          ) : undefined
        }
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    minHeight: 52,
  },
  cityScrollView: {
    flexGrow: 0,
    flexShrink: 1,
  },
  cityList: {
    paddingBottom: 24,
    flexGrow: 1,
  },
  cityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cityInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cityNameText: {
    fontSize: 16,
  },
});
