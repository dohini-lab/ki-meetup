import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { colors, radii, shadow } from '../theme';

type ButtonTone = 'primary' | 'ghost' | 'coral' | 'subtle';

export function AppButton({
  label,
  onPress,
  tone = 'primary',
  disabled = false,
  small = false,
  style,
  testID,
}: {
  label: string;
  onPress?: () => void;
  tone?: ButtonTone;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const palette = {
    primary: { bg: colors.teal, fg: colors.white, border: colors.teal },
    ghost: { bg: colors.card, fg: colors.teal, border: colors.borderStrong },
    coral: { bg: colors.coral, fg: colors.white, border: colors.coral },
    subtle: { bg: colors.mintSoft, fg: colors.teal, border: colors.mint },
  }[tone];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: palette.bg, borderColor: palette.border },
        pressed && !disabled && { opacity: 0.82 },
        disabled && { opacity: 0.45 },
        style,
      ]}
    >
      <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: palette.fg }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Badge({
  label,
  bg = colors.mint,
  fg = colors.teal,
  style,
}: {
  label: string;
  bg?: string;
  fg?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }, style]}>
      <Text style={[styles.badgeText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function SectionCard({
  children,
  style,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

export function CardTitle({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.cardTitle, style]}>{children}</Text>;
}

export function MutedText({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.teal} />
      {label ? <Text style={styles.muted}>{label}</Text> : null}
    </View>
  );
}

export function AvatarCircle({
  emoji,
  color,
  size = 40,
  emotionFace,
  dimmed = false,
}: {
  emoji: string;
  color: string;
  size?: number;
  emotionFace?: string;
  dimmed?: boolean;
}) {
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: color,
          backgroundColor: `${color}1F`,
          opacity: dimmed ? 0.6 : 1,
        },
      ]}
    >
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
      {emotionFace ? (
        <View style={[styles.avatarEmotion, { width: size * 0.44, height: size * 0.44, borderRadius: size * 0.22 }]}>
          <Text style={{ fontSize: size * 0.26 }}>{emotionFace}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSmall: {
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: radii.sm,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  buttonTextSmall: {
    fontSize: 12,
  },
  badge: {
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    ...shadow,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  muted: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.cream,
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  avatarEmotion: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
