import {
  isUserPlanExpired,
  PAID_PLAN_DEFAULT_HIGHLIGHTS,
  PLAN_DURATIONS,
} from '@/config/accessControl';
import { getDatabase } from '@/db/client';
import type {
  AccessPackage,
  CloudGlobalSettings,
  CloudUser,
  EffectivePermissions,
} from '@/types/models';

export interface UserPlanSummary {
  isAdmin: boolean;
  isFreeMode: boolean;
  isExpired: boolean;
  planName: string;
  durationLabel: string;
  expiresAt: string | null;
  daysRemaining: number | null;
  canUseAi: boolean;
  canUsePremiumTheme: boolean;
  canUseCloudSync: boolean;
  canUseCustomStorage: boolean;
  canExportGlobal: boolean;
  canDownloadMedia: boolean;
  freePlanMaxLocalItems: number;
  currentHighlights: string[];
  upgradeHighlights: string[];
}

export function getUserPlanSummary(
  user: CloudUser | null,
  pkg: AccessPackage | null,
  perms: EffectivePermissions,
  globalSettings?: CloudGlobalSettings | null
): UserPlanSummary {
  const isAdmin = user?.role === 'admin';
  const expired = isUserPlanExpired(user);
  const isFree =
    !isAdmin &&
    Boolean(
      expired ||
        !pkg ||
        pkg.isFreePlan ||
        pkg.id === 'pkg_free' ||
        user?.packageId === 'pkg_free'
    );

  const durSpec = PLAN_DURATIONS.find((d) => d.id === user?.planDuration);
  const durationLabel = isAdmin
    ? 'Master Admin (Unlimited)'
    : isFree && expired
      ? 'Plan Expired -> Free Mode'
      : durSpec?.label || (isFree ? 'Free Forever' : 'Active Plan');

  let daysRemaining: number | null = null;
  if (user?.planExpiresAt && user.planDuration !== 'lifetime' && !isAdmin) {
    const diff = Date.parse(user.planExpiresAt) - Date.now();
    daysRemaining = Math.max(0, Math.ceil(diff / 86_400_000));
  }

  const upgradeHighlights =
    globalSettings?.paidPlanFeatureHighlights && globalSettings.paidPlanFeatureHighlights.length > 0
      ? globalSettings.paidPlanFeatureHighlights
      : PAID_PLAN_DEFAULT_HIGHLIGHTS;

  const currentHighlights =
    pkg?.featureHighlights && pkg.featureHighlights.length > 0
      ? pkg.featureHighlights
      : isFree
        ? [
            'Riyaz Studio (Tanpura, Metronome & Harmonium Tuner)',
            'Own Local Bhajan Lyrics (Add, Edit & Delete)',
            'Local JSON Backup of Your Own Content',
          ]
        : upgradeHighlights;

  return {
    isAdmin,
    isFreeMode: isFree,
    isExpired: expired,
    planName: isAdmin ? 'Master Admin' : expired ? 'Free Plan (Expired Paid Tier)' : pkg?.name || 'Free Plan',
    durationLabel,
    expiresAt: user?.planExpiresAt ?? null,
    daysRemaining,
    canUseAi: isAdmin || (!isFree && Boolean(perms.capabilities.canUseAi)),
    canUsePremiumTheme: isAdmin || (!isFree && Boolean(perms.capabilities.canUsePremiumTheme)),
    canUseCloudSync: isAdmin || (!isFree && Boolean(perms.capabilities.canUseCloudSync)),
    canUseCustomStorage:
      isAdmin ||
      Boolean(user?.allowCustomStorage) ||
      Boolean(globalSettings?.allowPerUserCustomStorage && perms.capabilities.canUseCustomStorage),
    canExportGlobal: isAdmin || Boolean(perms.capabilities.canExport),
    canDownloadMedia: isAdmin || Boolean(perms.capabilities.canDownloadMedia),
    freePlanMaxLocalItems: Number(pkg?.maxLocalItems ?? globalSettings?.freePlanMaxLocalItems ?? 25),
    currentHighlights,
    upgradeHighlights,
  };
}

export function isOwnContent(
  user: Pick<CloudUser, 'id' | 'role'> | null | undefined,
  ownerUserId: string | null | undefined
): boolean {
  if (!user || !ownerUserId) return false;
  return ownerUserId === user.id;
}

export function canUserModifyRecord(
  user: Pick<CloudUser, 'id' | 'role'> | null | undefined,
  ownerUserId: string | null | undefined,
  perms: EffectivePermissions
): boolean {
  if (!user || user.role === 'admin') return true;
  if (ownerUserId && ownerUserId === user.id) {
    return Boolean(perms.capabilities.canCreateEdit);
  }
  if (ownerUserId && ownerUserId !== user.id) {
    return Boolean(perms.capabilities.canEditMasterData);
  }
  return Boolean(perms.capabilities.canEditMasterData);
}

export function canUserDeleteRecord(
  user: Pick<CloudUser, 'id' | 'role'> | null | undefined,
  ownerUserId: string | null | undefined,
  perms: EffectivePermissions
): boolean {
  if (!user || user.role === 'admin') return true;
  if (ownerUserId && ownerUserId === user.id) {
    return Boolean(perms.capabilities.canDelete);
  }
  return Boolean(perms.capabilities.canDelete && perms.capabilities.canEditMasterData);
}

const OWN_BACKUP_TABLES: { key: string; table: string }[] = [
  { key: 'bhajans', table: 'bhajans' },
  { key: 'saakhiItems', table: 'saakhi_items' },
  { key: 'performanceLists', table: 'performance_lists' },
  { key: 'eventBookings', table: 'event_bookings' },
  { key: 'posters', table: 'posters' },
  { key: 'favorites', table: 'favorites' },
];

export async function buildOwnLocalBackupPayload(userId: string): Promise<{
  format: 'sur_sangrah_personal_local_backup_v1';
  exportedAt: string;
  ownerUserId: string;
  totalRecords: number;
  datasets: Record<string, Record<string, unknown>[]>;
}> {
  const db = await getDatabase();
  const datasets: Record<string, Record<string, unknown>[]> = {};
  let totalRecords = 0;

  for (const { key, table } of OWN_BACKUP_TABLES) {
    const rows = await db
      .getAllAsync<Record<string, unknown>>(
        `SELECT * FROM ${table} WHERE owner_user_id = ? AND deleted_at IS NULL`,
        [userId]
      )
      .catch(() => []);
    datasets[key] = rows;
    totalRecords += rows.length;
  }

  return {
    format: 'sur_sangrah_personal_local_backup_v1',
    exportedAt: new Date().toISOString(),
    ownerUserId: userId,
    totalRecords,
    datasets,
  };
}
