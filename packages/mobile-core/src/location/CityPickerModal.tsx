import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  useWindowDimensions,
  TouchableWithoutFeedback,
} from 'react-native';
import { useCity } from './city-context';
import { useTheme } from '../theme';
import { Text } from '../ui/Text';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { haptic } from '../utils/haptics';
import { MapPin, X, Search, Navigation, Check, Building2 } from 'lucide-react-native';

export function CityPickerModal() {
  const { colors } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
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
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Monitor software keyboard height dynamically across Android and iOS
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, e => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const filteredCities = useMemo(() => {
    if (!search.trim()) return availableCities;
    const q = search.trim().toLowerCase();
    return availableCities.filter(c => c.toLowerCase().includes(q));
  }, [availableCities, search]);

  const handleClose = () => {
    Keyboard.dismiss();
    setSearch('');
    closeCityPicker();
  };

  const handleSelectCity = async (city: string) => {
    Keyboard.dismiss();
    haptic.selection();
    await setCity(city);
    setSearch('');
    closeCityPicker();
  };

  const handleAutoDetect = async () => {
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
  };

  // Keep sheet comfortably above the software keyboard while leaving top margin
  const maxSheetHeight = useMemo(() => {
    if (keyboardHeight > 0) {
      return Math.max(300, windowHeight - keyboardHeight - (Platform.OS === 'ios' ? 50 : 30));
    }
    return windowHeight * 0.85;
  }, [keyboardHeight, windowHeight]);

  return (
    <Modal visible={isPickerOpen} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        {/* Tap outside to dismiss modal / keyboard */}
        <TouchableWithoutFeedback onPress={handleClose}>
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              maxHeight: maxSheetHeight,
              marginBottom: keyboardHeight,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <MapPin size={20} color={colors.primary} />
              <Text variant="title2" style={{ marginLeft: 8 }}>
                Select Your City
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleClose}
              style={[styles.closeBtn, { backgroundColor: colors.muted }]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={18} color={colors.foreground} />
            </TouchableOpacity>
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
              <TouchableOpacity
                onPress={() => setSearch('')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.clearBtn}
              >
                <X size={14} color={colors.mutedForeground} />
              </TouchableOpacity>
            )}
          </View>

          {/* Auto-Detect Location Button (visible when not actively typing a query) */}
          {!search.trim() && (
            <TouchableOpacity
              style={[
                styles.gpsButton,
                { borderColor: colors.primary, backgroundColor: 'rgba(22, 163, 74, 0.08)' },
              ]}
              disabled={isDetecting}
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
            </TouchableOpacity>
          )}

          {/* Cities List */}
          <ScrollView
            style={styles.cityScrollView}
            contentContainerStyle={styles.cityList}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={true}
          >
            {/* Custom search option if query not exact match */}
            {search.trim().length > 0 &&
              !filteredCities.some(c => c.toLowerCase() === search.trim().toLowerCase()) && (
                <TouchableOpacity
                  onPress={() =>
                    handleSelectCity(search.trim().replace(/\b\w/g, l => l.toUpperCase()))
                  }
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
                    <Text
                      variant="bodyBold"
                      style={[styles.cityNameText, { color: colors.primary }]}
                    >
                      Select &quot;{search.trim()}&quot;
                    </Text>
                    <Badge label="Pick this city" variant="outline" />
                  </View>
                  <Check size={18} color={colors.primary} />
                </TouchableOpacity>
              )}

            {filteredCities.map(cityName => {
              const isSelected = selectedCity.toLowerCase() === cityName.toLowerCase();
              const hasLiveVenues = liveCities.some(
                lc => lc.toLowerCase() === cityName.toLowerCase(),
              );

              return (
                <TouchableOpacity
                  key={cityName}
                  onPress={() => handleSelectCity(cityName)}
                  style={[
                    styles.cityRow,
                    {
                      borderBottomColor: colors.border,
                      backgroundColor: isSelected ? 'rgba(22, 163, 74, 0.06)' : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.cityInfo}>
                    <Building2
                      size={16}
                      color={isSelected ? colors.primary : colors.mutedForeground}
                    />
                    <Text
                      variant="body"
                      style={[
                        styles.cityNameText,
                        isSelected && { fontWeight: '700', color: colors.primary },
                      ]}
                    >
                      {cityName}
                    </Text>
                    {hasLiveVenues && <Badge label="Live Turfs" variant="success" />}
                  </View>

                  {isSelected && <Check size={18} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingTop: 16,
    paddingHorizontal: 20,
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
  },
  clearBtn: {
    width: 20,
    height: 20,
    borderRadius: 10,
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
  },
  cityScrollView: {
    flexGrow: 1,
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
    paddingVertical: 14,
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
