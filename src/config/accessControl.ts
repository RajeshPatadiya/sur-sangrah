import type {
  AccessPackage,
  AppModuleKey,
  CloudUser,
  EffectivePermissions,
  PackageCapabilities,
  RecordEntityType,
} from '@/types/models';

export interface ModuleCatalogItem {
  key: AppModuleKey;
  label: string;
  description: string;
  routes: string[];
  tab?: 'library' | 'performance' | 'riyaz' | 'more';
}

export const MODULE_CATALOG: ModuleCatalogItem[] = [
  {
    key: 'bhajan_library',
    label: 'Bhajan & Santvani Library',
    description: 'Read lyrics, devotional texts, Gujarati/Hindi/English verses',
    routes: ['/(tabs)/library', '/bhajan'],
    tab: 'library',
  },
  {
    key: 'categories',
    label: 'Categories & Subcategories',
    description: 'Browse and organize Bhajan & Santvani categories',
    routes: ['/categories'],
    tab: 'library',
  },
  {
    key: 'pdf_books',
    label: 'PDF Books & Reader',
    description: 'Inbuilt PDF book reader, bookmarks, and page linking',
    routes: ['/pdf'],
    tab: 'more',
  },
  {
    key: 'performance_lists',
    label: 'Performance Lists & Live Stage',
    description: 'Stage setlists, live teleprompter, keep-awake mode',
    routes: ['/(tabs)/performance', '/performance'],
    tab: 'performance',
  },
  {
    key: 'event_calendar',
    label: 'Programs & Event Calendar',
    description: 'Event bookings, organizer contact, advance fees & reminders',
    routes: ['/events'],
    tab: 'more',
  },
  {
    key: 'music_library',
    label: 'Master Music Library',
    description: 'Central audio tracks, albums & playlists',
    routes: ['/music'],
    tab: 'more',
  },
  {
    key: 'taal_kit',
    label: 'Taal Kit Master Library',
    description: 'Admin-managed Taal audio & video rhythm library synced with Drive',
    routes: ['/taal-kit'],
    tab: 'more',
  },
  {
    key: 'saakhi_master',
    label: 'Master Saakhi / Doha / Chhaand',
    description: 'Standalone classical Saakhi, Doha, Chhaand & Soratha verses linked to Bhajans',
    routes: ['/saakhi'],
    tab: 'more',
  },
  {
    key: 'raags',
    label: 'Raag & Prahar Database',
    description: 'Classical Raags, Thaat, Vadi/Samvadi & Prahar timetable',
    routes: ['/raag'],
    tab: 'more',
  },
  {
    key: 'riyaz',
    label: 'Riyaz Studio, Tanpura & Metronome',
    description: 'Synthesized Tanpura drone, Metronome, Harmonium Sur & practice timer',
    routes: ['/(tabs)/riyaz', '/riyaz'],
    tab: 'riyaz',
  },
  {
    key: 'posters',
    label: 'Master Poster Studio',
    description: 'Create and export devotional event posters',
    routes: ['/poster'],
    tab: 'more',
  },
  {
    key: 'toolkit',
    label: 'Artist Live Toolkit',
    description: 'Scale chart, Harmonium Sur tones, stage launcher & Prahar view',
    routes: ['/toolkit'],
    tab: 'more',
  },
  {
    key: 'favorites',
    label: 'Favorites & Collections',
    description: 'Saved favorite Bhajans, PDFs, Raags & custom groups',
    routes: ['/favorites'],
    tab: 'more',
  },
  {
    key: 'search',
    label: 'Global Search',
    description: 'Search lyrics, books, tracks, and Raags across modules',
    routes: ['/search'],
    tab: 'more',
  },
  {
    key: 'drive_sync',
    label: 'Cloud & Drive Sync Center',
    description: 'Sync status, Drive link, and conflict resolution',
    routes: ['/drive'],
    tab: 'more',
  },
  {
    key: 'backup_export',
    label: 'Export, Backup & Restore',
    description: 'JSON, CSV, TXT, PDF & ZIP data exports',
    routes: ['/settings/backup'],
    tab: 'more',
  },
  {
    key: 'trash_bin',
    label: 'Master Trash Bin',
    description: 'Recover or permanently remove deleted records',
    routes: ['/settings/trash'],
    tab: 'more',
  },
  {
    key: 'activity_logs',
    label: 'Access Logs & Analytics',
    description: 'Practice stats, view counts & activity retention',
    routes: ['/settings/logs'],
    tab: 'more',
  },
  {
    key: 'notion_workspace',
    label: 'Notion Workspace & Sync',
    description: 'Browse Notion pages & databases, import/export & 2-way sync',
    routes: ['/notion', '/settings/integrations/notion'],
    tab: 'more',
  },
  {
    key: 'settings',
    label: 'Settings & Storage Config',
    description: 'Theme, Gujarati font, App Lock & backend preferences',
    routes: ['/settings'],
    tab: 'more',
  },
];

export const ALL_MODULE_KEYS: AppModuleKey[] = MODULE_CATALOG.map((m) => m.key);

export function buildAllModulesMap(defaultValue = true): Record<AppModuleKey, boolean> {
  return ALL_MODULE_KEYS.reduce((acc, key) => {
    acc[key] = defaultValue;
    return acc;
  }, {} as Record<AppModuleKey, boolean>);
}

export const FULL_CAPABILITIES: PackageCapabilities = {
  canCreateEdit: true,
  canDelete: true,
  canExport: true,
  canDownloadMedia: true,
  canViewDrmContent: true,
  canViewMasterData: true,
  canEditMasterData: true,
};

export const FULL_EFFECTIVE_PERMISSIONS: EffectivePermissions = {
  modules: buildAllModulesMap(true),
  allowedCategoryIds: 'all',
  capabilities: { ...FULL_CAPABILITIES },
};

export const DEFAULT_ACCESS_PACKAGES: Omit<AccessPackage, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'pkg_full',
    name: 'Full Access (Complete Studio)',
    description: 'All modules, menus, master data read/write, DRM media downloads, exports & cloud sync.',
    modules: buildAllModulesMap(true),
    allowedCategoryIds: 'all',
    capabilities: {
      canCreateEdit: true,
      canDelete: true,
      canExport: true,
      canDownloadMedia: true,
      canViewDrmContent: true,
      canViewMasterData: true,
      canEditMasterData: true,
    },
    isSystem: true,
  },
  {
    id: 'pkg_reader',
    name: 'Bhajan & Book Reader (Read-Only DRM)',
    description: 'Read Bhajans, PDF books & Favorites in-app without downloading or exporting raw files.',
    modules: {
      ...buildAllModulesMap(false),
      bhajan_library: true,
      categories: true,
      pdf_books: true,
      saakhi_master: true,
      favorites: true,
      search: true,
      settings: true,
    },
    allowedCategoryIds: 'all',
    capabilities: {
      canCreateEdit: false,
      canDelete: false,
      canExport: false,
      canDownloadMedia: false,
      canViewDrmContent: true,
      canViewMasterData: true,
      canEditMasterData: false,
    },
    isSystem: true,
  },
  {
    id: 'pkg_performer',
    name: 'Stage Performer Package',
    description: 'Bhajans, PDFs, Music, Taal Kit stream, Performance Lists, Events, Raags, Riyaz & Toolkit.',
    modules: {
      ...buildAllModulesMap(false),
      bhajan_library: true,
      categories: true,
      pdf_books: true,
      performance_lists: true,
      event_calendar: true,
      music_library: true,
      taal_kit: true,
      saakhi_master: true,
      raags: true,
      riyaz: true,
      toolkit: true,
      favorites: true,
      search: true,
      settings: true,
    },
    allowedCategoryIds: 'all',
    capabilities: {
      canCreateEdit: true,
      canDelete: false,
      canExport: false,
      canDownloadMedia: false,
      canViewDrmContent: true,
      canViewMasterData: true,
      canEditMasterData: false,
    },
    isSystem: true,
  },
  {
    id: 'pkg_riyaz',
    name: 'Student / Riyaz Practice',
    description: 'Riyaz Studio, Tanpura, Metronome, Taal Kit stream, and Raag Database only.',
    modules: {
      ...buildAllModulesMap(false),
      taal_kit: true,
      raags: true,
      riyaz: true,
      toolkit: true,
      favorites: true,
      settings: true,
    },
    allowedCategoryIds: 'all',
    capabilities: {
      canCreateEdit: true,
      canDelete: false,
      canExport: false,
      canDownloadMedia: false,
      canViewDrmContent: true,
      canViewMasterData: true,
      canEditMasterData: false,
    },
    isSystem: true,
  },
];

export function resolveEffectivePermissions(
  user: Pick<CloudUser, 'role' | 'status' | 'customPermissionsJson'> | null,
  pkg: AccessPackage | null
): EffectivePermissions {
  if (!user) {
    return FULL_EFFECTIVE_PERMISSIONS;
  }
  if (user.role === 'admin') {
    return FULL_EFFECTIVE_PERMISSIONS;
  }

  const baseModules = buildAllModulesMap(false);
  if (pkg?.modules) {
    for (const key of ALL_MODULE_KEYS) {
      if (pkg.modules[key] === true) {
        baseModules[key] = true;
      }
    }
  } else {
    // Minimal safe fallback if no package assigned yet
    baseModules.settings = true;
  }

  let allowedCategoryIds: string[] | 'all' = pkg?.allowedCategoryIds ?? 'all';
  const capabilities: PackageCapabilities = pkg?.capabilities
    ? {
        ...pkg.capabilities,
        canDownloadMedia: pkg.capabilities.canDownloadMedia ?? false,
        canViewDrmContent: pkg.capabilities.canViewDrmContent ?? true,
      }
    : {
        canCreateEdit: false,
        canDelete: false,
        canExport: false,
        canDownloadMedia: false,
        canViewDrmContent: true,
        canViewMasterData: true,
        canEditMasterData: false,
      };

  if (user.customPermissionsJson) {
    try {
      const override = JSON.parse(user.customPermissionsJson) as {
        modules?: Partial<Record<AppModuleKey, boolean>>;
        allowedCategoryIds?: string[] | 'all';
        capabilities?: Partial<PackageCapabilities>;
      };
      if (override.modules) {
        for (const [k, v] of Object.entries(override.modules)) {
          if (typeof v === 'boolean' && (ALL_MODULE_KEYS as string[]).includes(k)) {
            baseModules[k as AppModuleKey] = v;
          }
        }
      }
      if (override.allowedCategoryIds !== undefined) {
        allowedCategoryIds = override.allowedCategoryIds;
      }
      if (override.capabilities) {
        Object.assign(capabilities, override.capabilities);
      }
    } catch {
      // Ignore invalid override JSON
    }
  }

  return {
    modules: baseModules,
    allowedCategoryIds,
    capabilities,
  };
}

export function mapEntityTypeToModuleKey(entityType: RecordEntityType): AppModuleKey | null {
  if (entityType === 'bhajan') return 'bhajan_library';
  if (entityType === 'category' || entityType === 'subcategory') return 'categories';
  if (entityType.startsWith('pdf_')) return 'pdf_books';
  if (entityType.startsWith('performance_')) return 'performance_lists';
  if (entityType === 'event_booking') return 'event_calendar';
  if (entityType.startsWith('music_') || entityType.startsWith('playlist')) return 'music_library';
  if (entityType === 'taal_kit_item') return 'taal_kit';
  if (entityType === 'saakhi_item') return 'saakhi_master';
  if (
    entityType === 'raag' ||
    entityType === 'thaat' ||
    entityType === 'prahar' ||
    entityType === 'raag_prahar_mapping'
  ) {
    return 'raags';
  }
  if (
    entityType.startsWith('riyaz_') ||
    entityType.includes('preset') ||
    entityType === 'practice_recording'
  ) {
    return 'riyaz';
  }
  if (entityType.startsWith('poster')) return 'posters';
  if (entityType.startsWith('favorite')) return 'favorites';
  if (entityType === 'settings') return 'settings';
  return null;
}

export function matchModuleKeyForPathname(pathname: string): AppModuleKey | null {
  const clean = pathname.replace(/\/$/, '') || '/';
  if (clean === '/' || clean === '/(tabs)' || clean === '/(tabs)/more' || clean === '/more') return null;
  if (clean.startsWith('/auth') || clean.startsWith('/admin')) return null;

  for (const item of MODULE_CATALOG) {
    if (item.routes.some((route) => clean === route || clean.startsWith(`${route}/`))) {
      return item.key;
    }
  }
  if (clean === '/library' || clean.startsWith('/library/')) return 'bhajan_library';
  if (clean === '/performance' || clean.startsWith('/performance/')) return 'performance_lists';
  if (clean === '/riyaz' || clean.startsWith('/riyaz/')) return 'riyaz';
  return null;
}
