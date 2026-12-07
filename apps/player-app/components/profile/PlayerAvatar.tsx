import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text, useTheme } from '@turfhub/mobile-core';
import { resolveAvatarPreset } from '../../constants/profile-options';

interface PlayerAvatarProps {
  name?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  size?: number;
}

export function getPlayerInitials(name?: string | null, phone?: string | null): string {
  const cleanedName = (name || '').trim();
  const cleanedPhone = (phone || '').trim();
  if (cleanedName && cleanedName !== cleanedPhone) {
    return cleanedName
      .split(/\s+/)
      .map(part => part[0] || '')
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }
  return 'TH';
}

export function PlayerAvatar({ name, phone, avatarUrl, size = 58 }: PlayerAvatarProps) {
  const { colors } = useTheme();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  const preset = resolveAvatarPreset(avatarUrl);
  const trimmedUrl = (avatarUrl || '').trim();
  const isRemoteImage = /^https?:\/\/.+/i.test(trimmedUrl) && !imageFailed;
  const initials = getPlayerInitials(name, phone);
  const radius = Math.round(size / 2);

  if (isRemoteImage) {
    return (
      <Image
        source={{ uri: trimmedUrl }}
        onError={() => setImageFailed(true)}
        style={[
          styles.avatarBase,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: colors.muted,
          },
        ]}
        resizeMode="cover"
      />
    );
  }

  if (preset) {
    return (
      <View
        style={[
          styles.avatarBase,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: preset.bg,
          },
        ]}
      >
        <Text style={{ fontSize: Math.round(size * 0.46), lineHeight: Math.round(size * 0.56) }}>
          {preset.emoji}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.avatarBase,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.primary,
        },
      ]}
    >
      <Text
        variant="title2"
        style={{
          color: '#FFFFFF',
          fontWeight: '800',
          fontSize: Math.round(size * 0.36),
          lineHeight: Math.round(size * 0.44),
        }}
      >
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatarBase: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
});
