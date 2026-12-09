import React from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { hasModuleAccess, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const user = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);

  const canLibrary =
    hasModuleAccess(user, perms, 'bhajan_library') || hasModuleAccess(user, perms, 'categories');
  const canPerformance = hasModuleAccess(user, perms, 'performance_lists');
  const canRiyaz = hasModuleAccess(user, perms, 'riyaz');

  const isCompactWebPhone = Platform.OS === 'web' && width < 520;
  const bottomPad = Math.max(insets.bottom, isCompactWebPhone ? 12 : 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
          paddingHorizontal: isCompactWebPhone ? 2 : 8,
        },
        tabBarItemStyle: {
          minWidth: 0,
          flex: 1,
          paddingHorizontal: 1,
          justifyContent: 'center',
        },
        tabBarLabelStyle: {
          fontSize: isCompactWebPhone ? 10 : 11,
          fontWeight: '700',
          marginTop: 1,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home" size={isCompactWebPhone ? 20 : size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: 'Library',
          href: canLibrary ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="book" size={isCompactWebPhone ? 20 : size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="performance"
        options={{
          title: isCompactWebPhone ? 'Stage' : 'Performance',
          tabBarAccessibilityLabel: 'Performance',
          href: canPerformance ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="mic" size={isCompactWebPhone ? 20 : size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="riyaz"
        options={{
          title: 'Riyaz',
          href: canRiyaz ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="radio" size={isCompactWebPhone ? 20 : size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="grid" size={isCompactWebPhone ? 20 : size} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
