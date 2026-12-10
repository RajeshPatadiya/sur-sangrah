import { FULL_EFFECTIVE_PERMISSIONS } from '@/config/accessControl';
import type {
  AccessPackage,
  CloudGlobalSettings,
  CloudUser,
  EffectivePermissions,
} from '@/types/models';

let activeUser: CloudUser | null = null;
let activePackage: AccessPackage | null = null;
let activePermissions: EffectivePermissions = FULL_EFFECTIVE_PERMISSIONS;
let activeGlobalSettings: CloudGlobalSettings | null = null;

export function setActiveUserContext(ctx: {
  user: CloudUser | null;
  accessPackage?: AccessPackage | null;
  effectivePermissions?: EffectivePermissions;
  globalSettings?: CloudGlobalSettings | null;
}): void {
  activeUser = ctx.user;
  if (ctx.accessPackage !== undefined) activePackage = ctx.accessPackage;
  if (ctx.effectivePermissions !== undefined) activePermissions = ctx.effectivePermissions;
  if (ctx.globalSettings !== undefined) activeGlobalSettings = ctx.globalSettings;
}

export function getActiveUser(): CloudUser | null {
  return activeUser;
}

export function getActiveUserId(): string | null {
  return activeUser?.id ?? null;
}

export function getActiveAccessPackage(): AccessPackage | null {
  return activePackage;
}

export function getActiveEffectivePermissions(): EffectivePermissions {
  return activePermissions;
}

export function getActiveGlobalSettings(): CloudGlobalSettings | null {
  return activeGlobalSettings;
}
