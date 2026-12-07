import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { safeJsonParse } from '@/utils/format';

export interface ReminderConfig {
  dailyRiyaz: { enabled: boolean; hour: number; minute: number };
  scheduledPractice: { enabled: boolean };
  favoriteBhajanPractice: { enabled: boolean };
  currentPraharRaag: { enabled: boolean };
  pendingSync: { enabled: boolean };
  backupReminder: { enabled: boolean; intervalDays: number };
}

export const DEFAULT_REMINDER_CONFIG: ReminderConfig = {
  dailyRiyaz: { enabled: false, hour: 6, minute: 30 },
  scheduledPractice: { enabled: false },
  favoriteBhajanPractice: { enabled: false },
  currentPraharRaag: { enabled: false },
  pendingSync: { enabled: true },
  backupReminder: { enabled: true, intervalDays: 7 },
};

if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Ignore notification handler registration issues in limited runtimes
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const req = await Notifications.requestPermissionsAsync();
    return req.granted;
  } catch {
    return false;
  }
}

export async function applyReminderSchedules(): Promise<void> {
  try {
    const settings = await settingsRepo.getSettings();
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!settings.notificationsEnabled) return;

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const cfg = safeJsonParse<ReminderConfig>(settings.reminderConfigJson, DEFAULT_REMINDER_CONFIG);

    if (cfg.dailyRiyaz.enabled) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `${settings.appName} — Daily Riyaz Reminder`,
          body: 'Time for your daily Swara & Tanpura Riyaz session.',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: cfg.dailyRiyaz.hour,
          minute: cfg.dailyRiyaz.minute,
        },
      });
    }

    if (cfg.backupReminder.enabled) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `${settings.appName} — Backup Check`,
          body: 'Consider syncing or exporting a fresh backup of your Bhajans & Performance Lists.',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: Math.max(1, cfg.backupReminder.intervalDays) * 86400,
          repeats: true,
        },
      });
    }
  } catch {
    // Notifications unavailable on web/simulator without permission
  }
}
