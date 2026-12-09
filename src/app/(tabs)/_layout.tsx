import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { hasModuleAccess, useAuthStore } from '@/stores/useAuthStore';
import { useTheme } from '@/theme/ThemeProvider';

export default function TabsLayout() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const perms = useAuthStore((s) => s.effectivePermissions);

  const canLibrary =
    hasModuleAccess(user, perms, 'bhajan_library') || hasModuleAccess(user, perms, 'categories');
  const canPerformance = hasModuleAccess(user, perms, 'performance_lists');
  const canRiyaz = hasModuleAccess(user, perms, 'riyaz');

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: 'Library',
          href: canLibrary ? undefined : null,
          tabBarIcon: ({ color, size }) => <Ionicons name="book" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="performance"
        options={{
          title: 'Performance',
          href: canPerformance ? undefined : null,
          tabBarIcon: ({ color, size }) => <Ionicons name="mic" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="riyaz"
        options={{
          title: 'Riyaz',
          href: canRiyaz ? undefined : null,
          tabBarIcon: ({ color, size }) => <Ionicons name="radio" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => <Ionicons name="grid" size={size} color={color as string} />,
        }}
      />
    </Tabs>
  );
}
