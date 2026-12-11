export type SyncStatus = 'pending' | 'synced' | 'conflict' | 'error';
export type RecordEntityType =
  | 'category'
  | 'subcategory'
  | 'bhajan'
  | 'pdf_book'
  | 'pdf_bookmark'
  | 'pdf_page_reference'
  | 'performance_list'
  | 'performance_list_item'
  | 'music_track'
  | 'music_album'
  | 'playlist'
  | 'playlist_item'
  | 'raag'
  | 'thaat'
  | 'prahar'
  | 'raag_prahar_mapping'
  | 'favorite_group'
  | 'favorite'
  | 'riyaz_session'
  | 'riyaz_routine'
  | 'practice_recording'
  | 'tanpura_preset'
  | 'metronome_preset'
  | 'poster'
  | 'poster_template'
  | 'event_booking'
  | 'taal_kit_item'
  | 'saakhi_item'
  | 'poster_asset'
  | 'settings';

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  version: number;
  syncStatus: SyncStatus;
  cloudFileId: string | null;
  cloudRevision: string | null;
  checksum: string | null;
  ownerUserId?: string | null;
}

export interface UserProfile {
  id: string;
  name: string;
  stageName: string;
  email: string;
  phone: string;
  bio: string;
  avatarUri: string | null;
  defaultTradition: string;
  updatedAt: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentPalette = 'saffron' | 'indigo' | 'crimson' | 'teal';
export type LayoutDensity = 'comfortable' | 'compact';
export type GujaratiFontFamily = 'noto_sans' | 'noto_serif' | 'system';

export interface ThemePaletteCustomColors {
  background?: string;
  surface?: string;
  primary?: string;
  secondary?: string;
  text?: string;
  gold?: string;
}

export interface CustomThemeOverrides {
  presetName?: string;
  light?: ThemePaletteCustomColors;
  dark?: ThemePaletteCustomColors;
  allowUserThemeSwitch?: boolean;
}

export interface AdminAboutDeveloperConfig {
  masterDescription: string;
  developerTapCount: number;
  allowDeveloperInfoReveal: boolean;
  showDeveloperName: boolean;
  showDeveloperEmail: boolean;
  showDeveloperDonate: boolean;
  developerName: string;
  developerEmail: string;
  donateUpiId: string;
  donateLabel: string;
  donateNote?: string;
}

export interface AdminIosDistributionConfig {
  anisetteServerUrl: string;
  backupAnisetteUrls?: string[];
  altStoreSourceEnabled: boolean;
  preferredSideloadApp: 'sidestore' | 'altstore';
  directOtaHint: string;
}

export interface AdminDeveloperConfig {
  enabledIntegrations: {
    googleDrive: boolean;
    notion: boolean;
    centralCloud: boolean;
    mongodb: boolean;
    mysql: boolean;
    postgres: boolean;
    openai: boolean;
    gemini: boolean;
  };
  dataSourceModes: {
    bhajans: string;
    pdfs: string;
    music: string;
    raags: string;
    posters: string;
    events: string;
  };
  featureFlags: {
    enableLiveMicTuner: boolean;
    enableAiPitchFinder: boolean;
    enableAiPosterGenerator?: boolean;
    enablePosterStudio: boolean;
    enableBackgroundAudio: boolean;
    enableKeepScreenAwake: boolean;
  };
  aboutApp?: AdminAboutDeveloperConfig;
  iosDistribution?: AdminIosDistributionConfig;
}

export type MediaStorageBackend = 'local_only' | 'google_drive';
export type StructuredDatabaseBackend =
  | 'local_sqlite_only'
  | 'google_drive_json'
  | 'central_cloud'
  | 'mongodb'
  | 'mysql'
  | 'postgres_rest';

export type StorageArchitecturePreset =
  | 'individual_local'
  | 'central_cloud_only'
  | 'google_drive_plus_central_cloud'
  | 'google_drive_only'
  | 'mongodb_only'
  | 'mysql_only'
  | 'postgres_only'
  | 'google_drive_plus_mongodb'
  | 'google_drive_plus_mysql'
  | 'google_drive_plus_postgres';

export interface RemoteDatabaseConfig {
  centralCloudUrl?: string;
  mongoMode: 'atlas_data_api' | 'custom_rest';
  mongoEndpointUrl: string;
  mongoDataSource: string;
  mongoDatabaseName: string;
  mongoCollectionPrefix: string;
  mysqlEndpointUrl: string;
  mysqlDatabaseName: string;
  mysqlTablePrefix: string;
  postgresEndpointUrl: string;
  postgresSchema: string;
  postgresDialect: 'postgrest' | 'custom_rest';
  lastTestedAt: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestMessage: string | null;
}

export interface AppSettings {
  id: string;
  appName: string;
  themeMode: ThemeMode;
  accentPalette: AccentPalette;
  fontSizeScale: number;
  gujaratiFont: GujaratiFontFamily;
  layoutDensity: LayoutDensity;
  timezone: string;
  preferredTradition: string;
  defaultSaNote: string;
  defaultScale: string;
  defaultTanpuraPitchHz: number;
  defaultMetronomeBpm: number;
  defaultVolume: number;
  tunerReferenceHz?: number;
  autoSyncEnabled: boolean;
  syncWifiOnly: boolean;
  syncOnMobileData: boolean;
  syncPaused: boolean;
  syncModules: Record<string, boolean>;
  driveRootFolderName: string;
  driveFolderStructureJson: string;
  shortcutOrderJson: string;
  hiddenShortcutsJson?: string;
  bhajanVisibleFieldsJson: string;
  timeFormat?: '12h' | '24h';
  notificationsEnabled: boolean;
  reminderConfigJson: string;
  appLockEnabled: boolean;
  biometricEnabled: boolean;
  logRetentionDays: number;
  mediaStorageBackend: MediaStorageBackend;
  structuredDatabaseBackend: StructuredDatabaseBackend;
  remoteDbConfigJson: string;
  keepScreenAwake?: boolean;
  backgroundAudioEnabled?: boolean;
  customThemeJson?: string;
  developerConfigJson?: string;
  updatedAt: string;
}

export interface DriveAccount {
  id: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  connectedAt: string;
  rootFolderId: string | null;
  quotaLimitBytes: number | null;
  quotaUsedBytes: number | null;
  lastSyncedAt: string | null;
}

export interface DriveFolder {
  id: string;
  logicalKey: string;
  folderName: string;
  parentLogicalKey: string | null;
  cloudFolderId: string;
  updatedAt: string;
}

export type SyncOperationType =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'RESTORE'
  | 'UPLOAD_MEDIA'
  | 'MOVE'
  | 'RENAME';

export type SyncQueueStatus = 'queued' | 'in_progress' | 'completed' | 'failed';

export interface SyncOperation {
  id: string;
  entityType: RecordEntityType;
  entityId: string;
  operationType: SyncOperationType;
  payloadJson: string;
  localFilePath: string | null;
  targetFolderKey: string | null;
  uploadSessionUri: string | null;
  bytesUploaded: number;
  totalBytes: number;
  status: SyncQueueStatus;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncManifest {
  id: string;
  deviceId: string;
  lastSyncAt: string;
  totalSyncedRecords: number;
  manifestJson: string;
}

export interface SyncConflict {
  id: string;
  entityType: RecordEntityType;
  entityId: string;
  title: string;
  localJson: string;
  cloudJson: string;
  localUpdatedAt: string;
  cloudUpdatedAt: string;
  cloudRevision: string | null;
  resolvedAt: string | null;
  resolution: 'keep_local' | 'keep_cloud' | 'save_both' | 'restore_revision' | null;
}

export interface Category extends BaseEntity {
  name: string;
  gujaratiName: string;
  slug: string;
  kind: 'bhajan' | 'pdf' | 'music' | 'performance';
  color: string;
  icon: string;
  sortOrder: number;
  isDefault: boolean;
}

export interface Subcategory extends BaseEntity {
  categoryId: string;
  name: string;
  gujaratiName: string;
  sortOrder: number;
}

export interface Bhajan extends BaseEntity {
  entryType: 'bhajan' | 'song' | 'santvani';
  title: string;
  alternateTitle: string;
  saakhiDoha?: string;
  linkedSaakhiId?: string | null;
  gujaratiLyrics: string;
  hindiLyrics: string;
  otherLyrics: string;
  categoryId: string | null;
  subcategoryId: string | null;
  description: string;
  poetWriter: string;
  singer: string;
  traditionalSource: string;
  raagId: string | null;
  raagName: string;
  thaat: string;
  vadi: string;
  samvadi: string;
  aaroh: string;
  avaroh: string;
  pakad: string;
  jaati: string;
  prahar: string;
  recommendedSingingTime: string;
  scaleSur: string;
  taal: string;
  laya: string;
  musicTrackId: string | null;
  linkedPdfBookId: string | null;
  linkedPdfPage: number | null;
  notes: string;
  tags: string[];
  isFavorite: boolean;
}

export type SaakhiVerseType = 'saakhi' | 'doha' | 'chhaand' | 'soratha' | 'chopai';

export interface SaakhiItem extends BaseEntity {
  verseType: SaakhiVerseType;
  title: string;
  contentGujarati: string;
  contentHindi: string;
  contentOther: string;
  meaningNotes: string;
  poetWriter: string;
  raagName: string;
  categoryLabel: string;
  linkedBhajanId: string | null;
  tags: string[];
  isFavorite: boolean;
}

export interface PDFBook extends BaseEntity {
  title: string;
  categoryId: string | null;
  bookCategory: string;
  description: string;
  author: string;
  tags: string[];
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  lastOpenedPage: number;
  localPath: string | null;
  isDownloaded: boolean;
  isDrmProtected?: boolean;
  isFavorite: boolean;
  lastOpenedAt: string | null;
}

export interface PDFBookmark extends BaseEntity {
  pdfBookId: string;
  pageNumber: number;
  title: string;
  note: string;
  isFavorite: boolean;
}

export interface PDFPageReference extends BaseEntity {
  pdfBookId: string;
  cloudFileIdSnapshot: string | null;
  pdfTitleSnapshot: string;
  pageNumber: number;
  customTitle: string;
  categoryName: string;
  notes: string;
}

export interface PerformanceList extends BaseEntity {
  title: string;
  categoryId: string | null;
  categoryName: string;
  subcategoryName: string;
  description: string;
  coverColor: string;
  coverIcon: string;
  eventDate: string | null;
  venue: string;
  estimatedMinutes: number;
  sortOrder: number;
  isArchived: boolean;
  isFavorite: boolean;
}

export type PerformanceItemKind =
  | 'bhajan'
  | 'santvani'
  | 'song'
  | 'pdf_page'
  | 'audio'
  | 'custom_note'
  | 'intermission';

export interface PerformanceListItem extends BaseEntity {
  performanceListId: string;
  itemKind: PerformanceItemKind;
  sequenceNumber: number;
  title: string;
  categoryName: string;
  sourceLabel: string;
  bhajanId: string | null;
  pdfBookId: string | null;
  pdfPageNumber: number | null;
  pdfPageRefId: string | null;
  musicTrackId: string | null;
  raagName: string;
  prahar: string;
  scaleSur: string;
  estimatedMinutes: number;
  notes: string;
  isFavorite: boolean;
}

export interface MusicAlbum extends BaseEntity {
  title: string;
  artist: string;
  coverUri: string | null;
  description: string;
}

export interface MusicTrack extends BaseEntity {
  title: string;
  albumId: string | null;
  albumName: string;
  category: string;
  singer: string;
  instrument: string;
  raagId: string | null;
  raagName: string;
  scaleSur: string;
  taal: string;
  tempoBpm: number | null;
  durationSeconds: number;
  mimeType: string;
  fileSizeBytes: number;
  localPath: string | null;
  coverUri: string | null;
  isDownloaded: boolean;
  isDrmProtected?: boolean;
  isFavorite: boolean;
  tags: string[];
  notes: string;
}

export interface Playlist extends BaseEntity {
  title: string;
  description: string;
  isFavorite: boolean;
}

export interface PlaylistItem extends BaseEntity {
  playlistId: string;
  musicTrackId: string;
  sortOrder: number;
}

export interface Thaat extends BaseEntity {
  name: string;
  gujaratiName: string;
  notes: string;
  description: string;
}

export interface Prahar extends BaseEntity {
  indexNumber: number;
  name: string;
  gujaratiName: string;
  timeOfDayLabel: string;
  startTime24: string; // HH:mm
  endTime24: string;   // HH:mm
  iconName: string;
  colorHex: string;
  description: string;
}

export interface Raag extends BaseEntity {
  name: string;
  gujaratiName: string;
  hindiName: string;
  thaat: string;
  jaati: string;
  vadi: string;
  samvadi: string;
  aaroh: string;
  avaroh: string;
  pakad: string;
  singingTime: string;
  praharId: string | null;
  praharName: string;
  moodRasa: string;
  category: string;
  iconKey: string;
  colorHex: string;
  description: string;
  specialCharacteristics: string;
  riyazNotes: string;
  isFavorite: boolean;
}

export interface RaagPraharMapping extends BaseEntity {
  raagId: string;
  praharId: string;
  tradition: string;
  priority: number;
  notes: string;
}

export interface FavoriteGroup extends BaseEntity {
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  isDefault: boolean;
}

export type FavoriteTargetType =
  | 'bhajan'
  | 'pdf_book'
  | 'pdf_page'
  | 'performance_list'
  | 'music_track'
  | 'raag'
  | 'playlist';

export interface Favorite extends BaseEntity {
  groupId: string;
  targetType: FavoriteTargetType;
  targetId: string;
  titleSnapshot: string;
  subtitleSnapshot: string;
  metaJson: string;
}

export interface RiyazRoutine extends BaseEntity {
  title: string;
  focusType: 'raag' | 'alankar' | 'bhajan' | 'warmup' | 'mixed';
  targetMinutes: number;
  raagId: string | null;
  bhajanId: string | null;
  tanpuraPitch: string;
  metronomeBpm: number;
  notes: string;
  isFavorite: boolean;
}

export interface RiyazSession extends BaseEntity {
  routineId: string | null;
  title: string;
  focusType: 'raag' | 'alankar' | 'bhajan' | 'warmup' | 'mixed';
  raagId: string | null;
  bhajanId: string | null;
  durationSeconds: number;
  targetMinutes: number;
  completed: boolean;
  tanpuraNote: string;
  metronomeBpm: number | null;
  notes: string;
  practicedAt: string;
}

export interface PracticeRecording extends BaseEntity {
  sessionId: string | null;
  title: string;
  raagName: string;
  durationSeconds: number;
  localPath: string;
  notes: string;
}

export interface TanpuraPreset extends BaseEntity {
  name: string;
  saNoteIndex: number; // 0 = C .. 11 = B
  octave: number;
  fineCents: number;
  pattern: 'Sa-Pa' | 'Sa-Ma' | 'Sa-Ni' | 'Pa-Sa-Sa-Sa';
  timbre: 'classical_warm' | 'deep_concert' | 'bright_harmonium';
  volume: number;
  genderPreset: 'male' | 'female' | 'custom';
}

export interface MetronomePreset extends BaseEntity {
  name: string;
  bpm: number;
  beatsPerBar: number;
  timeSignature: '2/4' | '3/4' | '4/4' | '6/8' | '8/8';
  soundType: 'wooden_tok' | 'tabla_dhin' | 'manjira_bell' | 'digital';
  accentFirstBeat: boolean;
  volume: number;
}

export type PosterFormatId =
  | 'ig_portrait'
  | 'ig_story'
  | 'square'
  | 'fb_landscape'
  | 'a4_print';

export interface PosterLayer {
  id: string;
  type: 'text' | 'image' | 'shape' | 'motif' | 'border' | 'watermark' | 'social_badge' | 'qr';
  name: string;
  x: number; // percentage 0..100 of canvas width
  y: number; // percentage 0..100 of canvas height
  width: number; // percentage
  height: number; // percentage
  rotation: number; // degrees
  opacity: number; // 0..1
  visible: boolean;
  locked?: boolean;
  zIndex?: number;
  flipX?: boolean;
  flipY?: boolean;
  text?: string;
  fontSize?: number;
  fontWeight?: '600' | '700' | '800' | '900';
  fontFamily?:
    | 'noto_sans_gujarati'
    | 'noto_serif_gujarati'
    | 'gujarati_calligraphy'
    | 'english_calligraphy'
    | 'devanagari'
    | 'system_bold'
    | 'system_serif';
  fontStyle?: 'normal' | 'italic';
  letterSpacing?: number;
  lineHeightMultiplier?: number;
  textShadowColor?: string;
  textShadowRadius?: number;
  textStrokeColor?: string;
  textStrokeWidth?: number;
  textBackgroundColor?: string;
  textBackgroundRadius?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  imageUri?: string;
  cropMode?: 'cover' | 'contain' | 'circle' | 'arch' | 'cutout_glow' | 'rounded' | 'hexagon' | 'polaroid';
  photoFilter?: 'original' | 'warm_gold' | 'devotional_glow' | 'vibrant_stage' | 'sepia' | 'bw_tribute';
  faceGlowColor?: string;
  faceGlowRadius?: number;
  isLogoLayer?: boolean;
  shapeKind?: 'rect' | 'rounded' | 'circle' | 'divider' | 'arch_frame' | 'pill' | 'ribbon' | 'starburst' | 'toran_strip';
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  socialPlatform?: 'instagram' | 'youtube' | 'facebook' | 'whatsapp' | 'phone' | 'location' | 'calendar' | 'globe';
  socialHandleText?: string;
  qrPayload?: string;
  motifId?:
    | 'harmonium'
    | 'tabla'
    | 'manjira'
    | 'tamburo'
    | 'ektaro'
    | 'temple_bell'
    | 'saffron_flag'
    | 'jyot_diya'
    | 'om_lotus'
    | 'thirty_three_jyot'
    | 'garland_shradhanjali'
    | 'ramapir_ghodo'
    | 'trishul_damru';
}

export interface PosterEventFields {
  artistName: string;
  heading?: string;
  subtitle?: string;
  programTitle: string;
  eventDate: string;
  gujaratiDate: string;
  tithi?: string;
  dayName: string;
  venue: string;
  address: string;
  locationTheme?: string;
  dateTheme?: string;
  socialTheme?: string;
  posterThemeName?: string;
  startTime: string;
  jyotPragatyaTime: string;
  santvaniStartTime: string;
  guestNames: string;
  contactNumber: string;
  socialHandle: string;
}

export interface PosterTemplate extends BaseEntity {
  name: string;
  category:
    | 'santvani'
    | 'bhajan_sandhya'
    | 'live_music'
    | 'ramapir'
    | 'garba'
    | 'birthday'
    | 'memorial'
    | 'shradhanjali'
    | 'thirty_three_jyot'
    | 'diwa_jyot'
    | 'artist_promo';
  formatId: PosterFormatId;
  backgroundColor: string;
  gradientColors: [string, string];
  layersJson: string;
  defaultEventFieldsJson: string;
}

export interface Poster extends BaseEntity {
  title: string;
  templateId: string | null;
  category: string;
  formatId: PosterFormatId;
  backgroundColor: string;
  gradientColorsJson: string;
  layersJson: string;
  eventFieldsJson: string;
  exportedImagePath: string | null;
  isDraft: boolean;
}

export type PosterAssetCategory =
  | 'clipart'
  | 'social'
  | 'calligraphy'
  | 'background'
  | 'frame';

export interface PosterAsset extends BaseEntity {
  name: string;
  assetCategory: PosterAssetCategory;
  mimeType: string;
  fileName: string;
  fileSizeBytes: number;
  localPath: string | null;
  svgMarkup: string | null;
  isDownloaded: boolean;
  tags: string[];
}

export type ActivityEventType =
  | 'app_open'
  | 'pdf_open'
  | 'pdf_page'
  | 'bhajan_open'
  | 'song_open'
  | 'music_play'
  | 'performance_open'
  | 'raag_view'
  | 'riyaz_complete'
  | 'poster_create'
  | 'export'
  | 'sync';

export interface ActivityLog {
  id: string;
  eventType: ActivityEventType;
  recordId: string | null;
  recordTitle: string | null;
  durationSeconds: number | null;
  metadataJson: string | null;
  timestamp: string;
  syncedToDrive: boolean;
}

export type EventBookingStatus = 'booked' | 'confirmed' | 'completed' | 'cancelled';

export interface EventBooking extends BaseEntity {
  title: string;
  category: string;
  eventDate: string; // YYYY-MM-DD
  eventTime: string; // HH:mm
  endTime: string;
  venue: string;
  address: string;
  organizerName: string;
  organizerPhone: string;
  scaleSur: string;
  linkedPerformanceListId: string | null;
  honorariumAmount: string;
  advanceAmount: string;
  status: EventBookingStatus;
  reminderEnabled: boolean;
  reminderMinutesBefore: number;
  notificationId: string | null;
  notes: string;
}

export interface BackupRecord {
  id: string;
  fileName: string;
  backupType: 'full' | 'selective';
  format: 'json' | 'zip';
  sizeBytes: number;
  localPath: string | null;
  cloudFileId: string | null;
  recordSummaryJson: string;
  createdAt: string;
}

export type CloudUserRole = 'admin' | 'user';
export type CloudUserStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type AppModuleKey =
  | 'bhajan_library'
  | 'categories'
  | 'pdf_books'
  | 'performance_lists'
  | 'event_calendar'
  | 'music_library'
  | 'taal_kit'
  | 'saakhi_master'
  | 'raags'
  | 'riyaz'
  | 'posters'
  | 'toolkit'
  | 'favorites'
  | 'search'
  | 'drive_sync'
  | 'backup_export'
  | 'trash_bin'
  | 'activity_logs'
  | 'notion_workspace'
  | 'ai_studio'
  | 'settings';

export type PlanDurationId =
  | '1_month'
  | '3_months'
  | '6_months'
  | '1_year'
  | '2_years'
  | '3_years'
  | '5_years'
  | '10_years'
  | 'lifetime';

export interface PackageCapabilities {
  canCreateEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  canDownloadMedia: boolean;
  canViewDrmContent: boolean;
  canViewMasterData: boolean;
  canEditMasterData: boolean;
  canUseAi?: boolean;
  canUsePremiumTheme?: boolean;
  canUseCloudSync?: boolean;
  canUseCustomStorage?: boolean;
}

export type TaalKitMediaType = 'audio' | 'video';

export interface TaalKitItem extends BaseEntity {
  title: string;
  taalName: string;
  matraCount: number;
  scaleSur: string;
  tempoBpm: number | null;
  mediaType: TaalKitMediaType;
  mimeType: string;
  fileName: string;
  fileSizeBytes: number;
  description: string;
  categoryId: string | null;
  localPath: string | null;
  isDownloaded: boolean;
  isDrmProtected: boolean;
  isFavorite: boolean;
  tags: string[];
  notes: string;
}

export interface AccessPackage {
  id: string;
  name: string;
  description: string;
  modules: Partial<Record<AppModuleKey, boolean>>;
  allowedCategoryIds: string[] | 'all';
  capabilities: PackageCapabilities;
  isSystem: boolean;
  isFreePlan?: boolean;
  maxLocalItems?: number | null;
  featureHighlights?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface EffectivePermissions {
  modules: Record<AppModuleKey, boolean>;
  allowedCategoryIds: string[] | 'all';
  capabilities: PackageCapabilities;
}

export interface CloudUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: CloudUserRole;
  status: CloudUserStatus;
  packageId: string | null;
  packageName?: string | null;
  planDuration?: PlanDurationId | null;
  planStartsAt?: string | null;
  planExpiresAt?: string | null;
  allowCustomStorage?: boolean;
  customPermissionsJson: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
  lastLoginAt: string | null;
}

export interface CloudMasterDriveStatus {
  connected: boolean;
  email: string;
  displayName: string;
  photoUrl: string | null;
  rootFolderId: string | null;
  rootFolderName: string;
  quotaLimitBytes: number | null;
  quotaUsedBytes: number | null;
  hasDirectReadScope: boolean;
  hasRefreshToken: boolean;
  folderMap: Record<string, string>;
  status: 'connected' | 'disconnected' | 'expired';
  connectedAt: string | null;
  lastSyncedAt: string | null;
  tokenExpiresAt: string | null;
  updatedAt: string;
}

export interface CloudGlobalSettings {
  id: string;
  appName: string;
  announcementBanner: string;
  defaultThemeMode: ThemeMode;
  defaultAccentColor: AccentPalette;
  defaultGujaratiFont: GujaratiFontFamily;
  defaultFontSizeScale: number;
  allowSelfRegistration: boolean;
  requireAdminApproval: boolean;
  defaultPackageId: string;
  defaultStorageMode: StorageArchitecturePreset;
  maintenanceMode: boolean;
  allowAdminSelfLogin?: boolean;
  defaultKeepScreenAwake?: boolean;
  defaultBackgroundAudio?: boolean;
  allowPerUserCustomStorage?: boolean;
  driveRootFolderName?: string;
  driveAutoSyncEnabled?: boolean;
  driveSyncWifiOnly?: boolean;
  driveSyncOnMobileData?: boolean;
  driveSyncPaused?: boolean;
  masterDrive?: CloudMasterDriveStatus | null;
  paidPlanFeatureHighlights?: string[];
  freePlanMaxLocalItems?: number;
  customThemeJson?: string;
  developerConfigJson?: string;
  updatedAt: string;
  updatedBy: string | null;
}

export interface CloudAppRelease {
  id: string;
  version: string;
  buildNumber: number;
  tagName: string;
  commitSha: string;
  commitMessage: string;
  changelog: string;
  androidUrl: string;
  iosUrl: string;
  releasePageUrl: string;
  isLatest: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface CloudAuthSession {
  token: string;
  user: CloudUser;
  accessPackage: AccessPackage | null;
  effectivePermissions: EffectivePermissions;
  globalSettings: CloudGlobalSettings;
}
