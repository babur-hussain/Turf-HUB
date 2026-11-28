import React from 'react';
import { Text as RNText, TextStyle, StyleProp } from 'react-native';
import { useTheme } from '../theme';
import { Text, TextProps } from './Text';

interface FormattedTextProps extends Omit<TextProps, 'children'> {
  text?: string | null;
  boldStyle?: StyleProp<TextStyle>;
  boldColor?: string;
}

/**
 * FormattedText: renders markdown-style bold syntax (`**bold text**`)
 * across React Native applications, allowing bold sections inside descriptions.
 */
export function FormattedText({
  text,
  boldStyle,
  boldColor,
  style,
  color,
  variant = 'body',
  ...props
}: FormattedTextProps) {
  const { colors } = useTheme();

  if (!text) return null;

  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  const activeColor = color || colors.foreground;
  const activeBoldColor = boldColor || colors.foreground;

  return (
    <Text variant={variant} color={activeColor} style={style} {...props}>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          const inner = part.slice(2, -2);
          return (
            <RNText
              key={index}
              style={[
                {
                  fontWeight: '700',
                  color: activeBoldColor,
                },
                boldStyle,
              ]}
            >
              {inner}
            </RNText>
          );
        }
        return part;
      })}
    </Text>
  );
}
