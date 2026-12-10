import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuthStore } from '@/stores/useAuthStore';
import { isOwnContent } from '@/services/planEntitlements';

export function OwnerBadge({
  ownerUserId,
  compact = false,
}: {
  ownerUserId?: string | null;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  if (!isOwnContent(user, ownerUserId)) return null;

  return (
    <View
      style={[
        styles.badge,
        compact && styles.compactBadge,
        {
          backgroundColor: `${colors.secondary}18`,
          borderColor: `${colors.secondary}45`,
        },
      ]}
    >
      <Ionicons name="person-circle-outline" size={compact ? 11 : 13} color={colors.secondary} />
      <Text
        style={[
          styles.text,
          compact && styles.compactText,
          { color: colors.secondary },
        ]}
      >
        My Upload
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  compactBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  text: {
    fontSize: 10,
    fontWeight: '800',
  },
  compactText: {
    fontSize: 9,
  },
});
