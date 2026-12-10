import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '@/theme/ThemeProvider';

export function safeGoBack(fallbackRoute = '/(tabs)'): void {
  try {
    if (router.canGoBack()) {
      router.back();
      return;
    }
  } catch {
    // Fallback to landing dashboard when navigation stack is empty
  }
  router.replace(fallbackRoute as never);
}

export function safeGoHome(): void {
  router.replace('/(tabs)' as never);
}

export function AppHeader({
  title,
  subtitle,
  showBack = false,
  showHome = showBack,
  showThemeToggle = true,
  rightAction,
}: {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  showHome?: boolean;
  showThemeToggle?: boolean;
  rightAction?: React.ReactNode;
}) {
  const { isDark, colors, gujaratiFontBold, toggleTheme } = useTheme();
  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <View style={styles.headerLeft}>
        {showBack && (
          <Pressable
            onPress={() => safeGoBack()}
            style={({ pressed }) => [styles.iconBtn, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.7 : 1 }]}
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>
        )}
        {showHome && (
          <Pressable
            onPress={safeGoHome}
            style={({ pressed }) => [styles.iconBtn, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.7 : 1 }]}
            accessibilityLabel="Go to Home"
          >
            <Ionicons name="home-outline" size={19} color={colors.primary} />
          </Pressable>
        )}
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={[styles.headerTitle, { color: colors.text, fontFamily: gujaratiFontBold }]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[styles.headerRight, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
        {showThemeToggle ? (
          <Pressable
            onPress={() => {
              void toggleTheme();
            }}
            style={({ pressed }) => [styles.iconBtn, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.7 : 1 }]}
            accessibilityLabel={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            <Ionicons
              name={isDark ? 'sunny' : 'moon'}
              size={18}
              color={isDark ? colors.gold : colors.primary}
            />
          </Pressable>
        ) : null}
        {rightAction}
      </View>
    </View>
  );
}

export function Card({
  children,
  style,
  onPress,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  const { colors, compact } = useTheme();
  const baseStyle = [
    styles.card,
    {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      padding: compact ? 11 : 15,
    },
    style,
  ];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [...baseStyle, { opacity: pressed ? 0.85 : 1 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={baseStyle}>{children}</View>;
}

export function Chip({
  label,
  selected = false,
  onPress,
  color,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string;
}) {
  const { colors, gujaratiFontRegular } = useTheme();
  const activeBg = color || colors.primary;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? activeBg : colors.surfaceMuted,
          borderColor: selected ? activeBg : colors.border,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          {
            color: selected ? '#FFFFFF' : colors.textSecondary,
            fontFamily: gujaratiFontRegular,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function PrimaryButton({
  title,
  onPress,
  icon,
  variant = 'primary',
  disabled = false,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg =
    variant === 'danger'
      ? colors.danger
      : variant === 'secondary'
        ? colors.indigo
        : variant === 'outline'
          ? 'transparent'
          : colors.primary;
  const fg = variant === 'outline' ? colors.primary : '#FFFFFF';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor: variant === 'outline' ? colors.primary : bg,
          borderWidth: variant === 'outline' ? 1.5 : 0,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function SearchInput({
  value,
  onChangeText,
  placeholder = 'Search...',
  ...rest
}: TextInputProps) {
  const { colors, gujaratiFontRegular } = useTheme();
  return (
    <View style={[styles.searchBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
      <Ionicons name="search" size={18} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={[styles.searchInput, { color: colors.text, fontFamily: gujaratiFontRegular }]}
        {...rest}
      />
      {value ? (
        <Pressable onPress={() => onChangeText?.('')} hitSlop={8}>
          <Ionicons name="close-circle" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionTitle({
  title,
  actionLabel,
  onAction,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<TextStyle>;
}) {
  const { colors, gujaratiFontBold } = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: gujaratiFontBold }, style]}>
        {title}
      </Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction}>
          <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  actionTitle,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.emptyWrap}>
      <View style={[styles.emptyIconCircle, { backgroundColor: colors.surfaceMuted }]}>
        <Ionicons name={icon} size={32} color={colors.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.emptyMsg, { color: colors.textSecondary }]}>{message}</Text>
      {actionTitle && onAction ? (
        <PrimaryButton title={actionTitle} onPress={onAction} style={{ marginTop: 14 }} />
      ) : null}
    </View>
  );
}

export function LoadingView({ label = 'Loading...' }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.emptyWrap}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={{ color: colors.textSecondary, marginTop: 10 }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, gap: 10 },
  headerRight: { flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: 6 },
  iconBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 19, fontWeight: '700' },
  headerSubtitle: { fontSize: 12, marginTop: 1 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  buttonText: { fontSize: 14, fontWeight: '700' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  emptyWrap: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyMsg: { fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
