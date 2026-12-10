import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { router, useLocalSearchParams } from 'expo-router';
import { CompactDropdown } from '@/components/CompactDropdown';
import { InteractivePosterLayer } from '@/components/poster/InteractivePosterLayer';
import { PosterMotifSvg, PosterQrStickerSvg } from '@/components/poster/PosterMotifSvg';
import { PremiumUpgradeGate } from '@/components/PremiumUpgradeGate';
import { Chip, PrimaryButton } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { posterAssetRepo } from '@/db/repositories/posterAssetRepo';
import { posterRepo } from '@/db/repositories/posterRepo';
import { parseAdminDeveloperConfig } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { getUserPlanSummary } from '@/services/planEntitlements';
import { useAuthStore } from '@/stores/useAuthStore';
import { googleDriveApi } from '@/services/googleDriveApi';
import { getGujaratiPanchangForYmd } from '@/services/gujaratiPanchang';
import {
  AI_ENGINE_OPTIONS,
  applyAiEnhancementToExistingLayers,
  buildDevotionalPrompt,
  buildThemedPosterPreset,
  DEVOTIONAL_AI_PROMPTS,
  generateAiGujaratiPosterCopy,
  generatePosterBackdropWithAi,
  POSTER_MOOD_OPTIONS,
  type AiPosterEngineId,
  type PosterMoodId,
  type PosterThemePresetId,
} from '@/services/posterAiService';
import { secureBackendCredentials } from '@/services/storageBackends/secureBackendCredentials';
import { syncEngine } from '@/services/syncEngine';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type {
  PosterAsset,
  PosterAssetCategory,
  PosterEventFields,
  PosterFormatId,
  PosterLayer,
  PosterTemplate,
} from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';
import { safeJsonParse } from '@/utils/format';
import { generateUUID } from '@/utils/id';
import {
  copyPickedFileToAppStorage,
  copyTextToClipboardOrShare,
  getDocumentFileUri,
  localFileExists,
  readFileTextCrossPlatform,
} from '@/utils/platformFile';
import { capturePosterSnapshot } from '@/utils/posterCapture';
import {
  alignPosterLayer,
  createPosterHistory,
  duplicatePosterLayer,
  type PosterHistoryState,
  pushPosterHistory,
  redoPosterHistory,
  undoPosterHistory,
} from '@/utils/posterHistory';

type StudioTab = 'design' | 'bg' | 'text' | 'art' | 'photo' | 'controls';
type ArtSourceFilter =
  | 'drive_all'
  | 'drive_clipart'
  | 'drive_social'
  | 'drive_calligraphy'
  | 'drive_background'
  | 'drive_frame'
  | 'devotional'
  | 'shapes'
  | 'social';

const POSTER_FORMATS: Record<
  PosterFormatId,
  { label: string; short: string; ratio: number; exportW: number; exportH: number }
> = {
  ig_portrait: { label: 'IG Portrait (1080×1350)', short: '4:5 Post', ratio: 1080 / 1350, exportW: 1080, exportH: 1350 },
  ig_story: { label: 'IG Story / Reel (1080×1920)', short: '9:16 Story', ratio: 1080 / 1920, exportW: 1080, exportH: 1920 },
  square: { label: 'Square Feed (1080×1080)', short: '1:1 Square', ratio: 1, exportW: 1080, exportH: 1080 },
  fb_landscape: { label: 'Facebook / YouTube (1200×630)', short: '16:9 Wide', ratio: 1200 / 630, exportW: 1200, exportH: 630 },
  a4_print: { label: 'A4 Flyer Print (1240×1754)', short: 'A4 Print', ratio: 1240 / 1754, exportW: 1240, exportH: 1754 },
};

const GRADIENT_PRESETS: [string, [string, string]][] = [
  ['Royal Indigo', ['#1E1B4B', '#7C2D12']],
  ['Ramapir Saffron', ['#9A3412', '#F59E0B']],
  ['33 Jyot Sanctum', ['#31102F', '#B45309']],
  ['Shradhanjali Calm', ['#1F2937', '#78350F']],
  ['Midnight Stage', ['#0F172A', '#312E81']],
  ['Emerald Bhajan', ['#064E3B', '#1E1B4B']],
  ['Crimson Garba', ['#881337', '#EA580C']],
  ['Ivory Temple', ['#FFFBEB', '#FDE68A']],
];

const COLOR_SWATCHES = [
  '#FFFFFF',
  '#FCD34D',
  '#FDE68A',
  '#FB923C',
  '#EF4444',
  '#F43F5E',
  '#38BDF8',
  '#A78BFA',
  '#10B981',
  '#0F172A',
  '#7C2D12',
  '#1E1B4B',
];

const GLOW_SWATCHES = ['#FCD34D', '#EA580C', '#FFFFFF', '#F43F5E', '#38BDF8'];

const MOTIFS: NonNullable<PosterLayer['motifId']>[] = [
  'ramapir_ghodo',
  'thirty_three_jyot',
  'jyot_diya',
  'garland_shradhanjali',
  'om_lotus',
  'trishul_damru',
  'saffron_flag',
  'harmonium',
  'tabla',
  'manjira',
  'ektaro',
  'temple_bell',
];

const SOCIAL_ITEMS: { platform: NonNullable<PosterLayer['socialPlatform']>; label: string; sample: string }[] = [
  { platform: 'instagram', label: 'Instagram', sample: '@sur_sangrah' },
  { platform: 'youtube', label: 'YouTube', sample: 'Live Telecast' },
  { platform: 'facebook', label: 'Facebook', sample: 'FB Live' },
  { platform: 'whatsapp', label: 'WhatsApp', sample: '+91 98765 43210' },
  { platform: 'phone', label: 'Booking Call', sample: 'Call For Event' },
  { platform: 'location', label: 'Venue Pin', sample: 'Gujarat, India' },
  { platform: 'calendar', label: 'Date Pill', sample: 'રવિવાર • 9 PM' },
];

const INSPIRE_IDEAS = [
  'Grand golden temple arch for Ramapir Santvani with glowing saffron Nishan flags and diya bokeh.',
  'Symmetrical 33 Jyot Paath sanctum with warm brass ghee lamps and marigold toran garlands.',
  'Minimal midnight concert stage with soft golden spotlight halo for bhajan artist portrait cutout.',
  'Peaceful ivory and amber Shradhanjali memorial frame with delicate white jasmine corner garlands.',
  'Vibrant Navratri Lokdayro poster aura with deep crimson magenta glow and traditional mandap patterns.',
];

const DEFAULT_EVENT_FIELDS: PosterEventFields = {
  artistName: 'સુર સાધક',
  heading: '|| જય શ્રી રામાપીર ||',
  subtitle: 'ભવ્ય ભજન • સંતવાણી • લોકડાયરો',
  programTitle: 'ભવ્ય સંતવાણી મહોત્સવ',
  eventDate: '',
  gujaratiDate: '',
  tithi: '',
  dayName: '',
  venue: '',
  address: '',
  locationTheme: 'Temple / Mandap Outdoor',
  dateTheme: 'Vikram Samvat Panchang Badge',
  socialTheme: 'Instagram / YouTube Live',
  posterThemeName: 'Ramapir Santvani',
  startTime: '',
  jyotPragatyaTime: '',
  santvaniStartTime: '',
  guestNames: '',
  contactNumber: '',
  socialHandle: '@sur_sangrah',
};

export default function PosterEditorScreen() {
  const { templateId, posterId } = useLocalSearchParams<{ templateId?: string; posterId?: string }>();
  const { width, height } = useWindowDimensions();
  const isCompactPhone = width < 430;
  const { colors } = useTheme();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const canvasRef = useRef<React.ComponentRef<typeof View>>(null);

  const [currentPosterId, setCurrentPosterId] = useState<string | undefined>(posterId);
  const [title, setTitle] = useState('Santvani Event Poster');
  const [category, setCategory] = useState('santvani');

  const [history, setHistory] = useState<PosterHistoryState>(() =>
    createPosterHistory({
      layers: [],
      gradient: ['#1E1B4B', '#7C2D12'],
      formatId: 'ig_portrait',
    })
  );

  const { layers, gradient, formatId } = history.present;
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [eventFields, setEventFields] = useState<PosterEventFields>(DEFAULT_EVENT_FIELDS);

  const [activeTab, setActiveTab] = useState<StudioTab>('design');
  const [selectedDesignKey, setSelectedDesignKey] = useState<string>('preset:ramapir_santvani');
  const [artSource, setArtSource] = useState<ArtSourceFilter>('drive_all');
  const [driveAssets, setDriveAssets] = useState<PosterAsset[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<PosterTemplate[]>([]);
  const [syncingAssets, setSyncingAssets] = useState(false);
  const [downloadingAssetId, setDownloadingAssetId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [exportingSnapshot, setExportingSnapshot] = useState(false);
  const [canvasLayout, setCanvasLayout] = useState({ width: 320, height: 400 });

  const [eventModal, setEventModal] = useState(false);
  const [aiModal, setAiModal] = useState(false);
  const [layersModal, setLayersModal] = useState(false);
  const [exportModal, setExportModal] = useState(false);

  const [aiMode, setAiMode] = useState<'new' | 'enhance'>('enhance');
  const [aiEngine, setAiEngine] = useState<AiPosterEngineId>('inhouse');
  const [aiMoodId, setAiMoodId] = useState<PosterMoodId>('saffron_royale');
  const [aiPresetId, setAiPresetId] = useState<PosterThemePresetId>('ramapir_santvani');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [inspireIdx, setInspireIdx] = useState(0);
  const [openAiKey, setOpenAiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const settings = useAppStore((s) => s.settings);
  const authUser = useAuthStore((s) => s.user);
  const authPkg = useAuthStore((s) => s.accessPackage);
  const authPerms = useAuthStore((s) => s.effectivePermissions);
  const authGlobal = useAuthStore((s) => s.globalSettings);
  const planSummary = getUserPlanSummary(authUser, authPkg, authPerms, authGlobal);
  const devCfg = parseAdminDeveloperConfig(settings?.developerConfigJson);
  const canUsePosterAi = planSummary.canUseAi && devCfg.featureFlags.enableAiPosterGenerator !== false;

  const commitState = useCallback(
    (updater: (prev: PosterHistoryState['present']) => PosterHistoryState['present']) => {
      setHistory((prev) => pushPosterHistory(prev, updater(prev.present)));
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoPosterHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoPosterHistory(prev));
  }, []);

  // Keyboard shortcuts on Web (Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  const refreshAssetsAndTemplates = useCallback(async () => {
    const [assets, tpls] = await Promise.all([
      posterAssetRepo.listAssets().catch(() => [] as PosterAsset[]),
      posterRepo.listTemplates().catch(() => [] as PosterTemplate[]),
    ]);
    setDriveAssets(assets);
    setSavedTemplates(tpls);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refreshAssetsAndTemplates);
  }, [refreshAssetsAndTemplates, dataRevision]);

  useEffect(() => {
    secureBackendCredentials.getOpenAiApiKey().then(setOpenAiKey).catch(() => undefined);
    secureBackendCredentials.getGeminiApiKey().then(setGeminiKey).catch(() => undefined);
    (async () => {
      if (posterId) {
        const existing = await posterRepo.getPosterById(posterId);
        if (existing) {
          setCurrentPosterId(existing.id);
          setTitle(existing.title);
          setCategory(existing.category);
          setHistory(
            createPosterHistory({
              formatId: existing.formatId,
              gradient: safeJsonParse<[string, string]>(existing.gradientColorsJson, ['#1E1B4B', '#7C2D12']),
              layers: safeJsonParse<PosterLayer[]>(existing.layersJson, []),
            })
          );
          setEventFields(safeJsonParse<PosterEventFields>(existing.eventFieldsJson, DEFAULT_EVENT_FIELDS));
          return;
        }
      }
      if (templateId) {
        const tpls = await posterRepo.listTemplates();
        const tpl = tpls.find((t) => t.id === templateId);
        if (tpl) {
          setTitle(tpl.name);
          setCategory(tpl.category);
          setHistory(
            createPosterHistory({
              formatId: tpl.formatId,
              gradient: tpl.gradientColors,
              layers: safeJsonParse<PosterLayer[]>(tpl.layersJson, []),
            })
          );
          setEventFields(safeJsonParse<PosterEventFields>(tpl.defaultEventFieldsJson, DEFAULT_EVENT_FIELDS));
          return;
        }
      }
      const preset = buildThemedPosterPreset({
        presetId: 'ramapir_santvani',
        fields: DEFAULT_EVENT_FIELDS,
      });
      setHistory(
        createPosterHistory({
          formatId: 'ig_portrait',
          gradient: preset.gradient,
          layers: preset.layers,
        })
      );
      setEventFields(preset.updatedFields);
    })();
  }, [templateId, posterId]);

  const orderedLayers = [...layers].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;

  const updateLayer = (id: string, patch: Partial<PosterLayer>) => {
    commitState((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const updateSelected = (patch: Partial<PosterLayer>) => {
    if (!selectedLayerId) return;
    updateLayer(selectedLayerId, patch);
  };

  const nextZ = () => layers.reduce((mx, l) => Math.max(mx, l.zIndex ?? 0), 0) + 1;

  const addTextLayer = (
    text = 'નવું લખાણ / New Text',
    opts?: {
      name?: string;
      fontFamily?: PosterLayer['fontFamily'];
      fontSize?: number;
      color?: string;
      y?: number;
      textBackgroundColor?: string;
    }
  ) => {
    const id = generateUUID();
    commitState((prev) => ({
      ...prev,
      layers: [
        ...prev.layers,
        {
          id,
          type: 'text',
          name: opts?.name || 'Text Layer',
          x: 10,
          y: opts?.y ?? 44,
          width: 80,
          height: 12,
          rotation: 0,
          opacity: 1,
          visible: true,
          zIndex: nextZ(),
          text,
          fontSize: opts?.fontSize ?? 20,
          fontFamily: opts?.fontFamily ?? 'noto_sans_gujarati',
          color: opts?.color ?? '#FFFFFF',
          align: 'center',
          ...(opts?.textBackgroundColor ? { textBackgroundColor: opts.textBackgroundColor, textBackgroundRadius: 12 } : {}),
        },
      ],
    }));
    setSelectedLayerId(id);
  };

  const addMotifLayer = (motifId: NonNullable<PosterLayer['motifId']>) => {
    const id = generateUUID();
    commitState((prev) => ({
      ...prev,
      layers: [
        ...prev.layers,
        {
          id,
          type: 'motif',
          name: motifId.replace(/_/g, ' '),
          x: 38,
          y: 38,
          width: 24,
          height: 15,
          rotation: 0,
          opacity: 1,
          visible: true,
          zIndex: nextZ(),
          motifId,
          color: '#FCD34D',
        },
      ],
    }));
    setSelectedLayerId(id);
  };

  const addShapeLayer = (shapeKind: PosterLayer['shapeKind'] = 'rounded') => {
    const id = generateUUID();
    commitState((prev) => ({
      ...prev,
      layers: [
        ...prev.layers,
        {
          id,
          type: shapeKind === 'arch_frame' ? 'border' : 'shape',
          name: `${shapeKind} Element`,
          x: shapeKind === 'arch_frame' ? 4 : 14,
          y: shapeKind === 'arch_frame' ? 4 : 72,
          width: shapeKind === 'arch_frame' ? 92 : shapeKind === 'starburst' ? 28 : 72,
          height: shapeKind === 'arch_frame' ? 92 : shapeKind === 'starburst' ? 22 : 14,
          rotation: 0,
          opacity: 0.92,
          visible: true,
          zIndex: nextZ(),
          shapeKind,
          fillColor:
            shapeKind === 'starburst'
              ? '#F59E0B'
              : shapeKind === 'pill'
                ? 'rgba(217,119,6,0.88)'
                : 'rgba(15, 12, 29, 0.58)',
          strokeColor: '#FCD34D',
          strokeWidth: 1.5,
        },
      ],
    }));
    setSelectedLayerId(id);
  };

  const addSocialBadgeLayer = (
    platform: NonNullable<PosterLayer['socialPlatform']>,
    defaultLabel: string
  ) => {
    const id = generateUUID();
    const resolvedText =
      platform === 'instagram' && eventFields.socialHandle
        ? eventFields.socialHandle
        : platform === 'whatsapp' && eventFields.contactNumber
          ? eventFields.contactNumber
          : platform === 'location' && eventFields.venue
            ? eventFields.venue
            : defaultLabel;
    commitState((prev) => ({
      ...prev,
      layers: [
        ...prev.layers,
        {
          id,
          type: 'social_badge',
          name: `${platform} Badge`,
          x: 24,
          y: 86,
          width: 52,
          height: 8,
          rotation: 0,
          opacity: 1,
          visible: true,
          zIndex: nextZ(),
          socialPlatform: platform,
          socialHandleText: resolvedText,
          fillColor: 'rgba(15, 23, 42, 0.85)',
        },
      ],
    }));
    setSelectedLayerId(id);
  };

  const addQrLayer = () => {
    const id = generateUUID();
    commitState((prev) => ({
      ...prev,
      layers: [
        ...prev.layers,
        {
          id,
          type: 'qr',
          name: 'Event QR Code',
          x: 74,
          y: 79,
          width: 19,
          height: 15,
          rotation: 0,
          opacity: 1,
          visible: true,
          zIndex: nextZ(),
          qrPayload: eventFields.socialHandle || 'https://sur-sangrah.patadiya-rajesh2013.workers.dev',
          color: '#0F172A',
          fillColor: '#FFFFFF',
        },
      ],
    }));
    setSelectedLayerId(id);
  };

  const addImageLayer = async (
    cropMode: PosterLayer['cropMode'] = 'cutout_glow',
    mode: 'portrait' | 'logo' | 'background' = 'portrait'
  ) => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: mode !== 'background',
      quality: 0.92,
    });
    if (res.canceled || res.assets.length === 0) return;

    const stored = await copyPickedFileToAppStorage(
      'posters_assets',
      `${mode}_${Date.now()}.png`,
      res.assets[0].uri
    );

    const id = generateUUID();
    commitState((prev) => ({
      ...prev,
      layers: [
        ...prev.layers,
        {
          id,
          type: 'image',
          name:
            mode === 'logo'
              ? 'Artist Own Logo'
              : mode === 'background'
                ? 'Custom BG Photo'
                : 'Artist Portrait Cutout',
          x: mode === 'background' ? 0 : mode === 'logo' ? 76 : 30,
          y: mode === 'background' ? 0 : mode === 'logo' ? 6 : 34,
          width: mode === 'background' ? 100 : mode === 'logo' ? 18 : 40,
          height: mode === 'background' ? 100 : mode === 'logo' ? 12 : 30,
          rotation: 0,
          opacity: mode === 'background' ? 0.45 : 1,
          visible: true,
          zIndex: mode === 'background' ? 0 : nextZ(),
          imageUri: stored.uri,
          cropMode: mode === 'background' ? 'cover' : cropMode,
          isLogoLayer: mode === 'logo',
          faceGlowColor: mode === 'portrait' ? '#FCD34D' : undefined,
          faceGlowRadius: mode === 'portrait' ? 18 : 0,
          photoFilter: 'original',
        },
      ],
    }));
    setSelectedLayerId(id);
  };

  const applyThemePreset = (presetId: PosterThemePresetId, aiBackdropUri?: string) => {
    const existingPortrait = layers.find(
      (l) => l.type === 'image' && !l.isLogoLayer && l.name !== 'AI Devotional Backdrop'
    )?.imageUri;
    const existingLogo = layers.find((l) => l.type === 'image' && l.isLogoLayer)?.imageUri;
    const built = buildThemedPosterPreset({
      presetId,
      fields: eventFields,
      artistPhotoUri: existingPortrait,
      artistLogoUri: existingLogo,
      aiBackdropUri,
    });
    commitState((prev) => ({
      ...prev,
      gradient: built.gradient,
      layers: built.layers,
    }));
    setEventFields(built.updatedFields);
    setTitle(`${built.updatedFields.posterThemeName || 'Devotional'} Poster`);
  };

  const applySavedTemplateByKey = (designKey: string) => {
    setSelectedDesignKey(designKey);
    if (designKey.startsWith('preset:')) {
      const pid = designKey.replace('preset:', '') as PosterThemePresetId;
      setAiPresetId(pid);
      applyThemePreset(pid);
      return;
    }
    if (designKey.startsWith('tpl:')) {
      const tid = designKey.replace('tpl:', '');
      const tpl = savedTemplates.find((t) => t.id === tid);
      if (!tpl) return;
      commitState(() => ({
        formatId: tpl.formatId,
        gradient: tpl.gradientColors,
        layers: safeJsonParse<PosterLayer[]>(tpl.layersJson, []),
      }));
      setEventFields(safeJsonParse<PosterEventFields>(tpl.defaultEventFieldsJson, DEFAULT_EVENT_FIELDS));
      setTitle(tpl.name);
      setCategory(tpl.category);
    }
  };

  const addDriveAssetToCanvas = async (asset: PosterAsset) => {
    let resolvedUri: string | null = null;
    try {
      if (asset.svgMarkup) {
        resolvedUri = `data:image/svg+xml;utf8,${encodeURIComponent(asset.svgMarkup)}`;
      } else if (asset.localPath && (Platform.OS === 'web' || localFileExists(asset.localPath))) {
        if (asset.mimeType.includes('svg') || asset.fileName.toLowerCase().endsWith('.svg')) {
          const xml = await readFileTextCrossPlatform(asset.localPath).catch(() => null);
          resolvedUri = xml && xml.includes('<svg') ? `data:image/svg+xml;utf8,${encodeURIComponent(xml)}` : asset.localPath;
        } else {
          resolvedUri = asset.localPath;
        }
      } else if (asset.cloudFileId) {
        setDownloadingAssetId(asset.id);
        const destUri = getDocumentFileUri('poster_assets', asset.fileName);
        const dlPath = await googleDriveApi.downloadFileToLocal(asset.cloudFileId, destUri);
        await posterAssetRepo.markDownloaded(asset.id, dlPath);
        setDriveAssets((prev) =>
          prev.map((a) => (a.id === asset.id ? { ...a, localPath: dlPath, isDownloaded: true } : a))
        );
        if (asset.mimeType.includes('svg') || asset.fileName.toLowerCase().endsWith('.svg')) {
          const xml = await readFileTextCrossPlatform(dlPath).catch(() => null);
          resolvedUri = xml && xml.includes('<svg') ? `data:image/svg+xml;utf8,${encodeURIComponent(xml)}` : dlPath;
        } else {
          resolvedUri = dlPath;
        }
      }
    } catch (err) {
      Alert.alert(
        'Drive Asset Unavailable',
        err instanceof Error ? err.message : 'Unable to download asset from Google Drive.'
      );
      return;
    } finally {
      setDownloadingAssetId(null);
    }

    if (!resolvedUri) {
      Alert.alert('Missing File', 'Asset file is not cached offline and has no Drive file ID.');
      return;
    }

    const isBg = asset.assetCategory === 'background';
    const isFrame = asset.assetCategory === 'frame';
    const isBanner = asset.assetCategory === 'calligraphy' || asset.assetCategory === 'social';
    const id = generateUUID();
    commitState((prev) => ({
      ...prev,
      layers: [
        ...prev.layers,
        {
          id,
          type: 'image',
          name: asset.name,
          x: isBg ? 0 : isFrame ? 2 : isBanner ? 14 : 32,
          y: isBg ? 0 : isFrame ? 2 : isBanner ? 16 : 36,
          width: isBg ? 100 : isFrame ? 96 : isBanner ? 72 : 34,
          height: isBg ? 100 : isFrame ? 96 : isBanner ? 16 : 24,
          rotation: 0,
          opacity: isBg ? 0.85 : 1,
          visible: true,
          zIndex: isBg ? 0 : nextZ(),
          imageUri: resolvedUri!,
          cropMode: isBg ? 'cover' : 'contain',
        },
      ],
    }));
    setSelectedLayerId(id);
  };

  const handleSyncAssetsFromDrive = async () => {
    if (!(await syncRepo.getDriveAccount())) {
      Alert.alert('Connect Google Drive', 'Connect Google Drive in Cloud Storage & Sync to sync Posters/Poster Assets.');
      return;
    }
    setSyncingAssets(true);
    try {
      await syncEngine.runSyncNow({ bypassNetworkCheck: true });
      await refreshAssetsAndTemplates();
    } catch (err) {
      Alert.alert('Sync Failed', err instanceof Error ? err.message : 'Unable to sync Poster Assets.');
    } finally {
      setSyncingAssets(false);
    }
  };

  const handleRunAiStudioAction = async (
    action: 'create_new' | 'enhance_backdrop' | 'enhance_copy' | 'enhance_full'
  ) => {
    if (aiEngine === 'canva') {
      const promptBrief = buildDevotionalPrompt(aiPresetId, eventFields, aiPrompt);
      const briefText = `${promptBrief}\nTitle: ${eventFields.programTitle}\nArtist: ${eventFields.artistName}\nDate: ${eventFields.eventDate} (${eventFields.tithi || eventFields.gujaratiDate})\nVenue: ${eventFields.venue}`;
      await copyTextToClipboardOrShare(briefText, 'Canva AI Poster Brief');
      await Linking.openURL('https://www.canva.com/create/posters/');
      return;
    }

    setAiBusy(true);
    try {
      if (aiEngine === 'chatgpt' && openAiKey.trim()) {
        await secureBackendCredentials.saveOpenAiApiKey(openAiKey.trim());
      }
      if (aiEngine === 'gemini' && geminiKey.trim()) {
        await secureBackendCredentials.saveGeminiApiKey(geminiKey.trim());
      }

      if (action === 'create_new') {
        const res = await generatePosterBackdropWithAi({
          presetId: aiPresetId,
          customPrompt: aiPrompt,
          fields: eventFields,
          engine: aiEngine,
          moodId: aiMoodId,
        });
        applyThemePreset(aiPresetId, res.imageUri);
        commitState((prev) => ({ ...prev, gradient: res.gradient }));
        setAiModal(false);
        Alert.alert(
          'AI Poster Created',
          `Generated fresh "${aiEngine.toUpperCase()}" layout & backdrop.`
        );
        return;
      }

      const [backdropRes, copyRes] = await Promise.all([
        action === 'enhance_backdrop' || action === 'enhance_full'
          ? generatePosterBackdropWithAi({
              presetId: aiPresetId,
              customPrompt: aiPrompt,
              fields: eventFields,
              engine: aiEngine,
              moodId: aiMoodId,
            })
          : Promise.resolve(null),
        action === 'enhance_copy' || action === 'enhance_full'
          ? generateAiGujaratiPosterCopy({
              presetId: aiPresetId,
              fields: eventFields,
              customPrompt: aiPrompt,
              engine: aiEngine,
            })
          : Promise.resolve(null),
      ]);

      const enhanced = applyAiEnhancementToExistingLayers(layers, {
        presetId: aiPresetId,
        moodId: aiMoodId,
        backdropUri: backdropRes?.imageUri,
        copy: copyRes ?? undefined,
        harmonizeColors: true,
      });

      commitState((prev) => ({
        ...prev,
        gradient: enhanced.gradient,
        layers: enhanced.layers,
      }));
      if (copyRes) {
        setEventFields((prev) => ({
          ...prev,
          heading: copyRes.heading,
          programTitle: copyRes.programTitle,
          subtitle: copyRes.subtitle,
        }));
      }
      setAiModal(false);
      Alert.alert(
        'Existing Poster Enhanced',
        copyRes?.socialCaption
          ? `Your photos/logos were preserved!\n\nSuggested Share Caption:\n${copyRes.socialCaption}`
          : 'Backdrop and devotional color accents were upgraded while keeping all existing layers intact.'
      );
    } catch (err) {
      Alert.alert('AI Studio Error', err instanceof Error ? err.message : 'Unable to run AI enhancement.');
    } finally {
      setAiBusy(false);
    }
  };

  const applyEventFieldsToPoster = () => {
    const summaryText = [
      eventFields.eventDate ? `તા. ${eventFields.eventDate} (${eventFields.dayName})` : '',
      eventFields.tithi || eventFields.gujaratiDate,
      eventFields.venue ? `સ્થળ: ${eventFields.venue}` : '',
      eventFields.address,
      eventFields.jyotPragatyaTime ? `જ્યોત પ્રાગટ્ય: ${eventFields.jyotPragatyaTime}` : '',
      eventFields.santvaniStartTime ? `સંતવાણી: ${eventFields.santvaniStartTime}` : '',
      eventFields.contactNumber ? `સંપર્ક: ${eventFields.contactNumber}` : '',
      eventFields.socialHandle,
    ]
      .filter(Boolean)
      .join('\n');

    addTextLayer(summaryText || eventFields.programTitle, {
      name: 'Program Event Details',
      fontSize: 13,
      fontFamily: 'noto_sans_gujarati',
      y: 72,
      textBackgroundColor: 'rgba(15, 23, 42, 0.72)',
    });
    setEventModal(false);
  };

  const handleAutoFillTithi = () => {
    const targetYmd =
      eventFields.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(eventFields.eventDate)
        ? eventFields.eventDate
        : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(
            new Date().getDate()
          ).padStart(2, '0')}`;
    const p = getGujaratiPanchangForYmd(targetYmd);
    setEventFields((prev) => ({
      ...prev,
      eventDate: targetYmd,
      dayName: p.vaarGuj,
      gujaratiDate: `${p.gujaratiMonth} ${p.pakshaGuj} ${p.tithiNameGuj}`,
      tithi: p.fullGujaratiLabel,
    }));
  };

  const handleSaveDraft = async () => {
    const saved = await posterRepo.savePoster({
      id: currentPosterId,
      title,
      templateId: templateId ?? null,
      category,
      formatId,
      backgroundColor: gradient[0],
      gradientColorsJson: JSON.stringify(gradient),
      layersJson: JSON.stringify(layers),
      eventFieldsJson: JSON.stringify(eventFields),
      isDraft: true,
    });
    setCurrentPosterId(saved.id);
    bumpRevision();
    Alert.alert('Saved to Studio', 'Poster draft saved locally and queued for Google Drive.');
  };

  const handleExport = async (format: 'png' | 'jpg') => {
    if (!canvasRef.current) return;
    setExportModal(false);
    setExportingSnapshot(true);
    await new Promise((r) => setTimeout(r, 80));
    try {
      const dims = POSTER_FORMATS[formatId];
      const snapshot = await capturePosterSnapshot({
        canvasRef,
        format,
        width: dims.exportW,
        height: dims.exportH,
        title,
        gradient,
        layers: orderedLayers,
      });

      if (snapshot.kind === 'printed') {
        const saved = await posterRepo.savePoster({
          id: currentPosterId,
          title,
          templateId: templateId ?? null,
          category,
          formatId,
          backgroundColor: gradient[0],
          gradientColorsJson: JSON.stringify(gradient),
          layersJson: JSON.stringify(layers),
          eventFieldsJson: JSON.stringify(eventFields),
          exportedImagePath: snapshot.fileUri ?? null,
          isDraft: false,
        });
        setCurrentPosterId(saved.id);
        await activityRepo.log({ eventType: 'poster_create', recordId: saved.id, recordTitle: saved.title });
        bumpRevision();
        if (Platform.OS !== 'web' && snapshot.fileUri && (await Sharing.isAvailableAsync())) {
          await Sharing.shareAsync(snapshot.fileUri);
        } else {
          Alert.alert('Exported', `Exported high-res ${format.toUpperCase()} (${dims.exportW}×${dims.exportH}).`);
        }
        return;
      }

      const stored = await copyPickedFileToAppStorage('posters_exported', `poster_${generateUUID().slice(0, 8)}.${format}`, snapshot.tempUri);
      const saved = await posterRepo.savePoster({
        id: currentPosterId,
        title,
        templateId: templateId ?? null,
        category,
        formatId,
        backgroundColor: gradient[0],
        gradientColorsJson: JSON.stringify(gradient),
        layersJson: JSON.stringify(layers),
        eventFieldsJson: JSON.stringify(eventFields),
        exportedImagePath: stored.uri,
        isDraft: false,
      });
      setCurrentPosterId(saved.id);
      await activityRepo.log({ eventType: 'poster_create', recordId: saved.id, recordTitle: saved.title });
      bumpRevision();

      const perm = await MediaLibrary.requestPermissionsAsync();
      if (perm.granted) {
        await MediaLibrary.Asset.create(stored.uri);
      }

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(stored.uri);
      } else {
        Alert.alert('Exported', `Saved ${format.toUpperCase()} (${dims.exportW}×${dims.exportH}) to device gallery.`);
      }
    } catch (err) {
      Alert.alert('Export Error', err instanceof Error ? err.message : 'Unable to export poster.');
    } finally {
      setExportingSnapshot(false);
    }
  };

  const deleteSelectedLayer = async () => {
    if (!selectedLayer) return;
    const ok = await confirmAction({
      title: 'Delete Layer?',
      message: `Remove "${selectedLayer.name}" from this poster? (Use Undo to restore)`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    commitState((prev) => ({
      ...prev,
      layers: prev.layers.filter((l) => l.id !== selectedLayer.id),
    }));
    setSelectedLayerId(null);
  };

  const handleDuplicateSelected = () => {
    if (!selectedLayer) return;
    const dup = duplicatePosterLayer(selectedLayer, nextZ());
    commitState((prev) => ({
      ...prev,
      layers: [...prev.layers, dup],
    }));
    setSelectedLayerId(dup.id);
  };

  const moveLayerZ = (dir: 1 | -1, targetId = selectedLayerId) => {
    if (!targetId) return;
    const target = layers.find((l) => l.id === targetId);
    if (!target) return;
    updateLayer(target.id, { zIndex: Math.max(0, (target.zIndex ?? 1) + dir) });
  };

  const nudgeSelected = (dx: number, dy: number) => {
    if (!selectedLayer || selectedLayer.locked) return;
    updateSelected({
      x: Math.max(-10, Math.min(92, Number((selectedLayer.x + dx).toFixed(1)))),
      y: Math.max(-10, Math.min(94, Number((selectedLayer.y + dy).toFixed(1)))),
    });
  };

  const fmt = POSTER_FORMATS[formatId];
  const availCanvasW = Math.max(210, width - (isCompactPhone ? 20 : 40));
  const maxStageH = Math.max(200, Math.min(height * (isCompactPhone ? 0.38 : 0.5), 540));
  const responsiveCanvasW = Math.min(
    availCanvasW,
    maxStageH * fmt.ratio,
    formatId === 'fb_landscape' ? 460 : 380
  );

  const designOptions = [
    ...DEVOTIONAL_AI_PROMPTS.map((p) => ({
      value: `preset:${p.id}`,
      label: p.label,
      subtitle: p.gujTitle,
      icon: 'sparkles-outline' as const,
    })),
    ...savedTemplates.map((tpl) => ({
      value: `tpl:${tpl.id}`,
      label: tpl.name,
      subtitle: `${POSTER_FORMATS[tpl.formatId]?.short || tpl.formatId} • Saved Template`,
      icon: 'albums-outline' as const,
    })),
  ];

  const formatOptions = (Object.keys(POSTER_FORMATS) as PosterFormatId[]).map((fid) => ({
    value: fid,
    label: POSTER_FORMATS[fid].short,
    subtitle: POSTER_FORMATS[fid].label,
    icon: 'resize-outline' as const,
  }));

  const filteredDriveAssets =
    artSource === 'drive_all'
      ? driveAssets
      : artSource.startsWith('drive_')
        ? driveAssets.filter((a) => a.assetCategory === (artSource.replace('drive_', '') as PosterAssetCategory))
        : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0A0B14' }} edges={['top', 'bottom']}>
      {/* Responsive Top Studio Bar — never overflows on compact phones (e.g. iPhone 12 390px) */}
      <View style={styles.topBarWrapper}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/poster');
            }}
            style={[styles.topIconBtn, isCompactPhone && styles.topIconBtnCompact]}
          >
            <Ionicons name="arrow-back" size={isCompactPhone ? 18 : 20} color="#F8FAFC" />
          </Pressable>

          <View style={{ flex: 1, minWidth: 0, marginHorizontal: 4 }}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Poster Name"
              placeholderTextColor="#64748B"
              style={styles.titleInputInline}
            />
            <Text numberOfLines={1} style={styles.topSubText}>
              {fmt.short} • {layers.length} layers
            </Text>
          </View>

          {!isCompactPhone ? (
            <>
              <Pressable
                onPress={handleUndo}
                disabled={history.past.length === 0}
                style={[styles.topIconBtn, history.past.length === 0 && { opacity: 0.35 }]}
              >
                <Ionicons name="arrow-undo" size={18} color="#F8FAFC" />
              </Pressable>
              <Pressable
                onPress={handleRedo}
                disabled={history.future.length === 0}
                style={[styles.topIconBtn, history.future.length === 0 && { opacity: 0.35 }]}
              >
                <Ionicons name="arrow-redo" size={18} color="#F8FAFC" />
              </Pressable>
              <Pressable
                onPress={() => setShowGrid((g) => !g)}
                style={[styles.topIconBtn, showGrid && { backgroundColor: '#4338CA' }]}
              >
                <Ionicons name="grid-outline" size={17} color={showGrid ? '#FCD34D' : '#CBD5E1'} />
              </Pressable>
              <Pressable onPress={() => setLayersModal(true)} style={styles.topIconBtn}>
                <Ionicons name="layers-outline" size={18} color="#F8FAFC" />
              </Pressable>
            </>
          ) : (
            <Pressable
              onPress={() => {
                setAiMode(layers.length > 0 ? 'enhance' : 'new');
                setAiModal(true);
              }}
              style={[styles.topIconBtn, styles.topIconBtnCompact, { backgroundColor: '#6D28D9' }]}
            >
              <Ionicons name="sparkles" size={15} color="#FDE047" />
            </Pressable>
          )}

          <Pressable onPress={handleSaveDraft} style={[styles.savePill, isCompactPhone && styles.savePillCompact, { backgroundColor: '#1E293B' }]}>
            <Ionicons name="save-outline" size={14} color="#FDE68A" />
            <Text style={styles.savePillText}>Save</Text>
          </Pressable>

          <Pressable onPress={() => setExportModal(true)} style={[styles.savePill, isCompactPhone && styles.savePillCompact, { backgroundColor: '#7C3AED' }]}>
            <Ionicons name="share-social" size={14} color="#FFFFFF" />
            <Text style={styles.savePillText}>Share</Text>
          </Pressable>
        </View>

        {isCompactPhone ? (
          <View style={styles.compactToolStrip}>
            <Pressable
              onPress={handleUndo}
              disabled={history.past.length === 0}
              style={[styles.compactToolBtn, history.past.length === 0 && { opacity: 0.35 }]}
            >
              <Ionicons name="arrow-undo" size={15} color="#E2E8F0" />
              <Text style={styles.compactToolTxt}>Undo</Text>
            </Pressable>
            <Pressable
              onPress={handleRedo}
              disabled={history.future.length === 0}
              style={[styles.compactToolBtn, history.future.length === 0 && { opacity: 0.35 }]}
            >
              <Ionicons name="arrow-redo" size={15} color="#E2E8F0" />
              <Text style={styles.compactToolTxt}>Redo</Text>
            </Pressable>
            <Pressable
              onPress={() => setShowGrid((g) => !g)}
              style={[styles.compactToolBtn, showGrid && { backgroundColor: '#312E81' }]}
            >
              <Ionicons name="grid-outline" size={14} color={showGrid ? '#FCD34D' : '#CBD5E1'} />
              <Text style={[styles.compactToolTxt, showGrid && { color: '#FCD34D' }]}>Grid</Text>
            </Pressable>
            <Pressable onPress={() => setLayersModal(true)} style={styles.compactToolBtn}>
              <Ionicons name="layers-outline" size={14} color="#E2E8F0" />
              <Text style={styles.compactToolTxt}>Layers</Text>
            </Pressable>
            <Pressable onPress={() => setEventModal(true)} style={styles.compactToolBtn}>
              <Ionicons name="calendar-outline" size={14} color="#FDE68A" />
              <Text style={[styles.compactToolTxt, { color: '#FDE68A' }]}>Tithi</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Main Interactive Studio Canvas Viewport */}
      <View style={[styles.stageViewport, isCompactPhone && { padding: 8 }]}>
        <Pressable
          onPress={() => setSelectedLayerId(null)}
          style={{ width: '100%', alignItems: 'center', justifyContent: 'center' }}
        >
          <View
            ref={canvasRef}
            collapsable={false}
            onLayout={(e) =>
              setCanvasLayout({
                width: e.nativeEvent.layout.width,
                height: e.nativeEvent.layout.height,
              })
            }
            style={[
              styles.canvas,
              {
                width: responsiveCanvasW,
                aspectRatio: fmt.ratio,
              },
            ]}
          >
            <LinearGradient colors={gradient} style={[StyleSheet.absoluteFill, { borderRadius: 14 }]} />

            {orderedLayers
              .filter((l) => l.visible)
              .map((layer) => (
                <InteractivePosterLayer
                  key={layer.id}
                  layer={layer}
                  canvasWidth={canvasLayout.width}
                  canvasHeight={canvasLayout.height}
                  isSelected={selectedLayerId === layer.id}
                  snapEnabled={showGrid}
                  exportMode={exportingSnapshot}
                  onSelect={setSelectedLayerId}
                  onCommitTransform={updateLayer}
                />
              ))}

            {/* Snap / Rule-of-Thirds Overlay Grid */}
            {showGrid && !exportingSnapshot ? (
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <View style={[styles.gridLineV, { left: '50%', borderColor: 'rgba(56,189,248,0.65)' }]} />
                <View style={[styles.gridLineV, { left: '33.3%' }]} />
                <View style={[styles.gridLineV, { left: '66.6%' }]} />
                <View style={[styles.gridLineH, { top: '50%', borderColor: 'rgba(56,189,248,0.65)' }]} />
                <View style={[styles.gridLineH, { top: '33.3%' }]} />
                <View style={[styles.gridLineH, { top: '66.6%' }]} />
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>

      {/* Floating Quick Toolbar for Selected Layer */}
      {selectedLayer ? (
        <View style={styles.selectedStrip}>
          <Text numberOfLines={1} style={styles.selectedLabel}>
            {selectedLayer.name} ({selectedLayer.rotation}°)
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable
              onPress={() => updateSelected({ locked: !selectedLayer.locked })}
              style={styles.miniActionBtn}
            >
              <Ionicons
                name={selectedLayer.locked ? 'lock-closed' : 'lock-open-outline'}
                size={15}
                color={selectedLayer.locked ? '#FCD34D' : '#E2E8F0'}
              />
            </Pressable>
            <Pressable onPress={handleDuplicateSelected} style={styles.miniActionBtn}>
              <Ionicons name="copy-outline" size={15} color="#E2E8F0" />
            </Pressable>
            <Pressable onPress={() => updateSelected(alignPosterLayer(selectedLayer, 'center_h'))} style={styles.miniActionBtn}>
              <Ionicons name="locate-outline" size={15} color="#38BDF8" />
            </Pressable>
            <Pressable onPress={() => moveLayerZ(1)} style={styles.miniActionBtn}>
              <Ionicons name="arrow-up" size={15} color="#E2E8F0" />
            </Pressable>
            <Pressable onPress={() => moveLayerZ(-1)} style={styles.miniActionBtn}>
              <Ionicons name="arrow-down" size={15} color="#E2E8F0" />
            </Pressable>
            <Pressable onPress={deleteSelectedLayer} style={[styles.miniActionBtn, { backgroundColor: '#7F1D1D' }]}>
              <Ionicons name="trash-outline" size={15} color="#FCA5A5" />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.selectedStrip}>
          <Text style={styles.selectedLabel}>Tap any element to drag, corner-resize, or rotate</Text>
          <Pressable
            onPress={() => setAiModal(true)}
            style={[styles.miniActionBtn, { backgroundColor: '#7C3AED', paddingHorizontal: 10, flexDirection: 'row', gap: 4 }]}
          >
            <Ionicons name="sparkles" size={13} color="#FDE047" />
            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>AI Poster</Text>
          </Pressable>
        </View>
      )}

      {/* Contextual Inspector Tray above Bottom Dock */}
      <View style={[styles.inspectorTray, { maxHeight: isCompactPhone ? 185 : 210 }]}>
        <ScrollView horizontal={false} nestedScrollEnabled contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8 }}>
          {activeTab === 'design' ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1.35, minWidth: 0 }}>
                  <CompactDropdown
                    label="Template / Theme"
                    modalTitle="Choose Devotional Template"
                    selectedValue={selectedDesignKey}
                    options={designOptions}
                    onSelect={applySavedTemplateByKey}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <CompactDropdown
                    label="Size"
                    modalTitle="Poster Canvas Ratio"
                    selectedValue={formatId}
                    options={formatOptions}
                    onSelect={(fid) => commitState((prev) => ({ ...prev, formatId: fid as PosterFormatId }))}
                  />
                </View>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Chip label="Event Panchang Card" selected={false} onPress={() => setEventModal(true)} />
                  <Chip
                    label="AI Studio ✨"
                    selected={false}
                    color="#7C3AED"
                    onPress={() => {
                      setAiMode(layers.length > 0 ? 'enhance' : 'new');
                      setAiModal(true);
                    }}
                  />
                </View>
              </ScrollView>
            </View>
          ) : null}

          {activeTab === 'bg' ? (
            <View style={{ gap: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  {GRADIENT_PRESETS.map(([name, pair]) => (
                    <Pressable
                      key={name}
                      onPress={() => commitState((prev) => ({ ...prev, gradient: pair }))}
                      style={{ alignItems: 'center', width: 58 }}
                    >
                      <LinearGradient colors={pair} style={styles.gradSwatch} />
                      <Text numberOfLines={1} style={styles.swatchLabel}>
                        {name}
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable onPress={() => addImageLayer('cover', 'background')} style={styles.bgPhotoBtn}>
                    <Ionicons name="image-outline" size={20} color="#FDE68A" />
                    <Text style={{ color: '#FDE68A', fontSize: 10, fontWeight: '700' }}>BG Photo</Text>
                  </Pressable>
                </View>
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <Text style={styles.trayMicroLabel}>Tone 1:</Text>
                  {COLOR_SWATCHES.map((c) => (
                    <Pressable
                      key={`g1_${c}`}
                      onPress={() => commitState((prev) => ({ ...prev, gradient: [c, prev.gradient[1]] }))}
                      style={[styles.dotSwatch, { backgroundColor: c }]}
                    />
                  ))}
                </View>
              </ScrollView>
            </View>
          ) : null}

          {activeTab === 'text' ? (
            <View style={{ gap: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Chip
                    label="+ Headline"
                    selected={false}
                    onPress={() =>
                      addTextLayer('ભવ્ય સંતવાણી', {
                        name: 'Headline',
                        fontSize: 24,
                        fontFamily: 'gujarati_calligraphy',
                        color: '#FCD34D',
                        y: 26,
                      })
                    }
                  />
                  <Chip
                    label="+ Calligraphy"
                    selected={false}
                    onPress={() =>
                      addTextLayer('સ્વર: શ્રી રાજેશભાઈ', {
                        name: 'Artist Calligraphy',
                        fontSize: 20,
                        fontFamily: 'english_calligraphy',
                        color: '#FFFFFF',
                        y: 66,
                      })
                    }
                  />
                  <Chip
                    label="+ Pill Badge"
                    selected={false}
                    onPress={() =>
                      addTextLayer('રવિવાર • રાત્રે 9:00 કલાકે', {
                        name: 'Badge Text',
                        fontSize: 13,
                        color: '#FFFFFF',
                        y: 78,
                        textBackgroundColor: '#D97706',
                      })
                    }
                  />
                  <Chip label="+ Event Info" selected={false} onPress={() => setEventModal(true)} />
                </View>
              </ScrollView>

              {selectedLayer && (selectedLayer.type === 'text' || selectedLayer.type === 'watermark') ? (
                <View style={{ gap: 6 }}>
                  <TextInput
                    value={selectedLayer.text || ''}
                    onChangeText={(v) => updateSelected({ text: v })}
                    multiline
                    placeholder="Edit text..."
                    placeholderTextColor="#64748B"
                    style={styles.darkInput}
                  />
                  <CompactDropdown
                    label="Calligraphy & Script Font"
                    modalTitle="Select Poster Font"
                    selectedValue={selectedLayer.fontFamily || 'noto_sans_gujarati'}
                    options={[
                      { value: 'gujarati_calligraphy', label: 'Gujarati Calligraphy', subtitle: 'Traditional bold calligraphic stroke', icon: 'brush-outline' },
                      { value: 'noto_serif_gujarati', label: 'Gujarati Serif', subtitle: 'Classical temple & book serif', icon: 'book-outline' },
                      { value: 'noto_sans_gujarati', label: 'Gujarati Sans', subtitle: 'Modern clean sans-serif', icon: 'text-outline' },
                      { value: 'english_calligraphy', label: 'English Calligraphy', subtitle: 'Elegant italic artist name script', icon: 'sparkles-outline' },
                      { value: 'devanagari', label: 'Devanagari / Hindi', subtitle: 'Bhajan & mantra script', icon: 'musical-note-outline' },
                      { value: 'system_bold', label: 'System Bold', subtitle: 'High-contrast venue/date label', icon: 'shield-checkmark-outline' },
                    ]}
                    onSelect={(fam) => updateSelected({ fontFamily: fam as PosterLayer['fontFamily'] })}
                  />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                      <Chip
                        label={`Size ${selectedLayer.fontSize || 18}`}
                        selected={false}
                        onPress={() => updateSelected({ fontSize: Math.min(54, (selectedLayer.fontSize || 18) + 2) })}
                      />
                      <Chip
                        label="A-"
                        selected={false}
                        onPress={() => updateSelected({ fontSize: Math.max(9, (selectedLayer.fontSize || 18) - 2) })}
                      />
                      <Chip
                        label="Outline"
                        selected={Boolean(selectedLayer.textStrokeColor)}
                        onPress={() =>
                          updateSelected(
                            selectedLayer.textStrokeColor
                              ? { textStrokeColor: undefined, textStrokeWidth: 0 }
                              : { textStrokeColor: '#0F172A', textStrokeWidth: 2 }
                          )
                        }
                      />
                      <Chip
                        label="Pill BG"
                        selected={Boolean(selectedLayer.textBackgroundColor)}
                        onPress={() =>
                          updateSelected(
                            selectedLayer.textBackgroundColor
                              ? { textBackgroundColor: undefined }
                              : { textBackgroundColor: 'rgba(15,23,42,0.78)', textBackgroundRadius: 12 }
                          )
                        }
                      />
                      <Chip
                        label="Shadow"
                        selected={Boolean(selectedLayer.textShadowColor)}
                        onPress={() =>
                          updateSelected(
                            selectedLayer.textShadowColor
                              ? { textShadowColor: undefined, textShadowRadius: 0 }
                              : { textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 6 }
                          )
                        }
                      />
                      {COLOR_SWATCHES.slice(0, 7).map((c) => (
                        <Pressable
                          key={`tc_${c}`}
                          onPress={() => updateSelected({ color: c })}
                          style={[
                            styles.dotSwatch,
                            { backgroundColor: c, borderColor: selectedLayer.color === c ? '#38BDF8' : '#475569' },
                          ]}
                        />
                      ))}
                    </View>
                  </ScrollView>
                </View>
              ) : null}
            </View>
          ) : null}

          {activeTab === 'art' ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <CompactDropdown
                    label="Art, Drive & Calligraphy Source"
                    modalTitle="Select Asset Category"
                    selectedValue={artSource}
                    options={[
                      { value: 'drive_all', label: `All Drive Assets (${driveAssets.length})`, subtitle: 'Posters/Poster Assets synced from Admin & Drive', icon: 'logo-google' },
                      { value: 'drive_clipart', label: 'Drive Clip Art', subtitle: 'Lamps, instruments & devotional stickers', icon: 'sparkles-outline' },
                      { value: 'drive_calligraphy', label: 'Drive Calligraphy Titles', subtitle: 'Gujarati & Hindi calligraphic titles', icon: 'brush-outline' },
                      { value: 'drive_social', label: 'Drive Social & Live Badges', subtitle: 'YouTube, Instagram, WhatsApp stickers', icon: 'share-social-outline' },
                      { value: 'drive_frame', label: 'Drive Frames & Borders', subtitle: 'Decorative arches & corner borders', icon: 'scan-outline' },
                      { value: 'drive_background', label: 'Drive Backgrounds', subtitle: 'Full-bleed devotional backdrops', icon: 'image-outline' },
                      { value: 'devotional', label: 'Built-in SVG Motifs', subtitle: 'Harmonium, Tabla, Ramapir, 33 Jyot', icon: 'flame-outline' },
                      { value: 'shapes', label: 'Shapes & Ribbons', subtitle: 'Cards, starbursts, arches', icon: 'shapes-outline' },
                      { value: 'social', label: 'Social Badges & QR', subtitle: 'Instant handle badges & scannable QR', icon: 'qr-code-outline' },
                    ]}
                    onSelect={(val) => setArtSource(val as ArtSourceFilter)}
                  />
                </View>
                <Pressable
                  onPress={handleSyncAssetsFromDrive}
                  disabled={syncingAssets}
                  style={styles.refreshAssetsBtn}
                >
                  {syncingAssets ? (
                    <ActivityIndicator size="small" color="#FCD34D" />
                  ) : (
                    <>
                      <Ionicons name="cloud-download-outline" size={16} color="#FCD34D" />
                      <Text style={{ color: '#FDE68A', fontSize: 10, fontWeight: '700' }}>Sync</Text>
                    </>
                  )}
                </Pressable>
              </View>

              {artSource.startsWith('drive_') ? (
                filteredDriveAssets.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {filteredDriveAssets.map((asset) => {
                        const previewUri = asset.svgMarkup
                          ? `data:image/svg+xml;utf8,${encodeURIComponent(asset.svgMarkup)}`
                          : asset.localPath;
                        const isBusy = downloadingAssetId === asset.id;
                        return (
                          <Pressable
                            key={asset.id}
                            onPress={() => addDriveAssetToCanvas(asset)}
                            style={styles.artTile}
                          >
                            {isBusy ? (
                              <ActivityIndicator size="small" color="#FCD34D" />
                            ) : previewUri && (Platform.OS === 'web' || !asset.svgMarkup) ? (
                              <Image
                                source={{ uri: previewUri }}
                                style={{ width: 32, height: 32, borderRadius: 6, resizeMode: 'contain' }}
                              />
                            ) : (
                              <Ionicons
                                name={
                                  asset.assetCategory === 'calligraphy'
                                    ? 'brush'
                                    : asset.assetCategory === 'frame'
                                      ? 'scan'
                                      : asset.assetCategory === 'social'
                                        ? 'share-social'
                                        : 'sparkles'
                                }
                                size={22}
                                color="#FCD34D"
                              />
                            )}
                            <Text numberOfLines={1} style={styles.artTileText}>
                              {asset.name}
                            </Text>
                            {!asset.isDownloaded && !asset.svgMarkup && asset.cloudFileId ? (
                              <Ionicons
                                name="cloud-outline"
                                size={10}
                                color="#38BDF8"
                                style={{ position: 'absolute', top: 3, right: 4 }}
                              />
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                ) : (
                  <Text style={styles.trayHint}>
                    No assets in this Drive folder category yet. Admin can upload files into Posters/Poster Assets.
                  </Text>
                )
              ) : artSource === 'devotional' ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {MOTIFS.map((m) => (
                      <Pressable key={m} onPress={() => addMotifLayer(m)} style={styles.artTile}>
                        <PosterMotifSvg motifId={m} size={30} />
                        <Text numberOfLines={1} style={styles.artTileText}>
                          {m.replace(/_/g, ' ')}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              ) : artSource === 'shapes' ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Chip label="+ Card Box" selected={false} onPress={() => addShapeLayer('rounded')} />
                    <Chip label="+ Pill Ribbon" selected={false} onPress={() => addShapeLayer('pill')} />
                    <Chip label="+ Starburst" selected={false} onPress={() => addShapeLayer('starburst')} />
                    <Chip label="+ Circle Emblem" selected={false} onPress={() => addShapeLayer('circle')} />
                    <Chip label="+ Gold Frame" selected={false} onPress={() => addShapeLayer('arch_frame')} />
                  </View>
                </ScrollView>
              ) : (
                <View style={{ gap: 6 }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                      {SOCIAL_ITEMS.map((item) => (
                        <Chip
                          key={item.platform}
                          label={item.label}
                          selected={false}
                          onPress={() => addSocialBadgeLayer(item.platform, item.sample)}
                        />
                      ))}
                      <Pressable onPress={addQrLayer} style={styles.artTile}>
                        <PosterQrStickerSvg payload="SurSangrah" size={26} />
                        <Text style={styles.artTileText}>QR Code</Text>
                      </Pressable>
                    </View>
                  </ScrollView>
                  {selectedLayer && (selectedLayer.type === 'social_badge' || selectedLayer.type === 'qr') ? (
                    <TextInput
                      value={
                        selectedLayer.type === 'qr'
                          ? selectedLayer.qrPayload || ''
                          : selectedLayer.socialHandleText || ''
                      }
                      onChangeText={(v) =>
                        updateSelected(selectedLayer.type === 'qr' ? { qrPayload: v } : { socialHandleText: v })
                      }
                      placeholder={selectedLayer.type === 'qr' ? 'Enter QR URL or phone...' : 'Enter handle / number / venue...'}
                      placeholderTextColor="#64748B"
                      style={styles.darkInput}
                    />
                  ) : null}
                </View>
              )}
            </View>
          ) : null}

          {activeTab === 'photo' ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                <Chip label="+ Artist Cutout" selected={false} onPress={() => addImageLayer('cutout_glow', 'portrait')} />
                <Chip label="+ Artist Logo" selected={false} onPress={() => addImageLayer('contain', 'logo')} />
                <Chip label="+ BG Photo" selected={false} onPress={() => addImageLayer('cover', 'background')} />
              </View>
              {selectedLayer?.type === 'image' ? (
                <View style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <CompactDropdown
                        label="Mask / Cutout"
                        modalTitle="Photo Crop & Cutout"
                        selectedValue={selectedLayer.cropMode || 'cutout_glow'}
                        options={[
                          { value: 'cutout_glow', label: 'Cutout + Glow' },
                          { value: 'circle', label: 'Circle Avatar' },
                          { value: 'arch', label: 'Temple Arch' },
                          { value: 'rounded', label: 'Rounded Card' },
                          { value: 'polaroid', label: 'Polaroid Frame' },
                          { value: 'cover', label: 'Full Cover' },
                          { value: 'contain', label: 'Contain / Logo' },
                        ]}
                        onSelect={(cm) => updateSelected({ cropMode: cm as PosterLayer['cropMode'] })}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <CompactDropdown
                        label="Color Filter"
                        modalTitle="Photo Color Grade"
                        selectedValue={selectedLayer.photoFilter || 'original'}
                        options={[
                          { value: 'original', label: 'Original' },
                          { value: 'warm_gold', label: 'Warm Gold' },
                          { value: 'devotional_glow', label: 'Devotional Glow' },
                          { value: 'vibrant_stage', label: 'Stage Vibrant' },
                          { value: 'sepia', label: 'Classic Sepia' },
                          { value: 'bw_tribute', label: 'B&W Tribute' },
                        ]}
                        onSelect={(flt) => updateSelected({ photoFilter: flt as PosterLayer['photoFilter'] })}
                      />
                    </View>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                      <Text style={styles.trayMicroLabel}>Glow Aura:</Text>
                      {GLOW_SWATCHES.map((sw) => (
                        <Pressable
                          key={`glow_${sw}`}
                          onPress={() => updateSelected({ faceGlowColor: sw, faceGlowRadius: 20 })}
                          style={[styles.dotSwatch, { backgroundColor: sw }]}
                        />
                      ))}
                    </View>
                  </ScrollView>
                </View>
              ) : (
                <Text style={styles.trayHint}>Add an artist cutout portrait or select an existing photo layer to apply masks, glow, and color filters.</Text>
              )}
            </View>
          ) : null}

          {activeTab === 'controls' ? (
            selectedLayer ? (
              <View style={{ gap: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Chip label="←" selected={false} onPress={() => nudgeSelected(-2, 0)} />
                    <Chip label="↑" selected={false} onPress={() => nudgeSelected(0, -2)} />
                    <Chip label="↓" selected={false} onPress={() => nudgeSelected(0, 2)} />
                    <Chip label="→" selected={false} onPress={() => nudgeSelected(2, 0)} />
                    <Chip label="Rot -15°" selected={false} onPress={() => updateSelected({ rotation: selectedLayer.rotation - 15 })} />
                    <Chip label="Rot 0°" selected={false} onPress={() => updateSelected({ rotation: 0 })} />
                    <Chip label="Rot +15°" selected={false} onPress={() => updateSelected({ rotation: selectedLayer.rotation + 15 })} />
                    <Chip label="Flip H" selected={Boolean(selectedLayer.flipX)} onPress={() => updateSelected({ flipX: !selectedLayer.flipX })} />
                    <Chip label="Flip V" selected={Boolean(selectedLayer.flipY)} onPress={() => updateSelected({ flipY: !selectedLayer.flipY })} />
                  </View>
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Chip label="W+" selected={false} onPress={() => updateSelected({ width: Math.min(100, selectedLayer.width + 6) })} />
                    <Chip label="W-" selected={false} onPress={() => updateSelected({ width: Math.max(8, selectedLayer.width - 6) })} />
                    <Chip label="H+" selected={false} onPress={() => updateSelected({ height: Math.min(100, selectedLayer.height + 5) })} />
                    <Chip label="H-" selected={false} onPress={() => updateSelected({ height: Math.max(5, selectedLayer.height - 5) })} />
                    <Chip
                      label={`Opacity ${Math.round(selectedLayer.opacity * 100)}%`}
                      selected={false}
                      onPress={() =>
                        updateSelected({
                          opacity: selectedLayer.opacity <= 0.35 ? 1 : Number((selectedLayer.opacity - 0.15).toFixed(2)),
                        })
                      }
                    />
                    <Chip label="Center H" selected={false} onPress={() => updateSelected(alignPosterLayer(selectedLayer, 'center_h'))} />
                    <Chip label="Center V" selected={false} onPress={() => updateSelected(alignPosterLayer(selectedLayer, 'center_v'))} />
                  </View>
                </ScrollView>
              </View>
            ) : (
              <Text style={styles.trayHint}>Select any element on the canvas to nudge, rotate, flip, adjust opacity, or resize.</Text>
            )
          ) : null}
        </ScrollView>
      </View>

      {/* Bottom Icon Navigation Dock (PosterMaker / Canva UX) */}
      <View style={styles.bottomDock}>
        {(
          [
            ['design', 'Templates', 'color-wand-outline'],
            ['bg', 'Background', 'albums-outline'],
            ['art', 'Art & Social', 'sparkles-outline'],
            ['text', 'Text', 'text'],
            ['photo', 'Image', 'image-outline'],
            ['controls', 'Controls', 'options-outline'],
          ] as [StudioTab, string, keyof typeof Ionicons.glyphMap][]
        ).map(([key, label, icon]) => {
          const active = activeTab === key;
          return (
            <Pressable key={key} onPress={() => setActiveTab(key)} style={styles.dockTab}>
              <Ionicons name={icon} size={19} color={active ? '#FCD34D' : '#94A3B8'} />
              <Text style={[styles.dockLabel, active && { color: '#FCD34D', fontWeight: '800' }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Deep Multi-Model AI Poster Studio Modal (Create New OR Enhance Existing Canvas) */}
      <Modal visible={aiModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>AI Poster Studio</Text>
              {!canUsePosterAi ? (
                <View style={{ gap: 12 }}>
                  {!devCfg.featureFlags.enableAiPosterGenerator ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                      AI Poster Generator is currently disabled in Admin Developer Controls.
                    </Text>
                  ) : (
                    <PremiumUpgradeGate
                      featureTitle="AI Poster Studio & Multi-Model Art"
                      featureDescription="AI Backdrop generation, Gujarati heading & copy auto-writer, and ChatGPT/Gemini/Canva poster prompts require an active Paid SaaS Plan."
                    />
                  )}
                  <PrimaryButton title="Close" variant="outline" onPress={() => setAiModal(false)} />
                </View>
              ) : (
              <>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 10 }}>
                Enhance your current poster (preserving uploaded artist photos & logos) or generate a brand-new devotional design using your chosen AI model.
              </Text>

              {/* Mode Switcher: Enhance Existing vs Create New */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <Chip
                  label="Enhance Current Poster"
                  selected={aiMode === 'enhance'}
                  onPress={() => setAiMode('enhance')}
                />
                <Chip
                  label="Create New Poster"
                  selected={aiMode === 'new'}
                  onPress={() => setAiMode('new')}
                />
              </View>

              <View style={{ gap: 8, marginBottom: 10 }}>
                <CompactDropdown
                  label="AI Model / Engine"
                  modalTitle="Choose AI Poster Model"
                  selectedValue={aiEngine}
                  options={AI_ENGINE_OPTIONS.map((opt) => ({
                    value: opt.id,
                    label: `${opt.label} (${opt.badge})`,
                    subtitle: opt.description,
                    icon: opt.id === 'chatgpt' ? 'planet-outline' : opt.id === 'gemini' ? 'sparkles' : opt.id === 'canva' ? 'open-outline' : 'color-wand-outline',
                  }))}
                  onSelect={(val) => setAiEngine(val as AiPosterEngineId)}
                  fullWidth
                />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <CompactDropdown
                      label="Devotional Theme"
                      modalTitle="Choose Event Theme"
                      selectedValue={aiPresetId}
                      options={DEVOTIONAL_AI_PROMPTS.map((p) => ({
                        value: p.id,
                        label: p.label,
                        subtitle: p.gujTitle,
                      }))}
                      onSelect={(val) => setAiPresetId(val as PosterThemePresetId)}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <CompactDropdown
                      label="Mood Palette"
                      modalTitle="Choose Color Atmosphere"
                      selectedValue={aiMoodId}
                      options={POSTER_MOOD_OPTIONS.map((m) => ({
                        value: m.id,
                        label: m.label,
                        subtitle: `${m.gradient[0]} → ${m.gradient[1]}`,
                      }))}
                      onSelect={(val) => setAiMoodId(val as PosterMoodId)}
                    />
                  </View>
                </View>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Prompt / Custom Styling Idea</Text>
                <Pressable
                  onPress={() => {
                    const nextIdea = INSPIRE_IDEAS[inspireIdx % INSPIRE_IDEAS.length];
                    setInspireIdx((i) => i + 1);
                    setAiPrompt(nextIdea);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}
                >
                  <Ionicons name="bulb" size={14} color={colors.gold} />
                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>Inspire me</Text>
                </Pressable>
              </View>
              <TextInput
                value={aiPrompt}
                onChangeText={setAiPrompt}
                multiline
                placeholder={buildDevotionalPrompt(aiPresetId, eventFields)}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, borderColor: colors.border, minHeight: 76, textAlignVertical: 'top' }]}
              />

              {aiEngine === 'chatgpt' ? (
                <>
                  <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 4 }}>
                    ChatGPT / OpenAI API Key (Encrypted Vault)
                  </Text>
                  <TextInput
                    value={openAiKey}
                    onChangeText={setOpenAiKey}
                    secureTextEntry
                    placeholder="sk-... (stored in device vault)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                  />
                </>
              ) : null}

              {aiEngine === 'gemini' ? (
                <>
                  <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 4 }}>
                    Google Gemini API Key (Encrypted Vault)
                  </Text>
                  <TextInput
                    value={geminiKey}
                    onChangeText={setGeminiKey}
                    secureTextEntry
                    placeholder="AIza... (stored in device vault)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                  />
                </>
              ) : null}

              {aiBusy ? <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 10 }} /> : null}

              <View style={{ gap: 8, marginTop: 4 }}>
                {aiMode === 'enhance' ? (
                  <>
                    <PrimaryButton
                      title="AI Enhance Backdrop (Keep My Photos & Text)"
                      icon="image"
                      disabled={aiBusy}
                      onPress={() => handleRunAiStudioAction('enhance_backdrop')}
                    />
                    <PrimaryButton
                      title="AI Write Gujarati Headings & Harmonize Colors"
                      icon="brush"
                      variant="secondary"
                      disabled={aiBusy}
                      onPress={() => handleRunAiStudioAction('enhance_copy')}
                    />
                    <PrimaryButton
                      title="Full AI Upgrade (Backdrop + Gujarati Copy + Glow)"
                      icon="sparkles"
                      variant="outline"
                      disabled={aiBusy}
                      onPress={() => handleRunAiStudioAction('enhance_full')}
                    />
                  </>
                ) : (
                  <PrimaryButton
                    title={
                      aiEngine === 'canva'
                        ? 'Copy Brief & Open Canva Studio'
                        : `Generate New Poster (${AI_ENGINE_OPTIONS.find((e) => e.id === aiEngine)?.label || 'AI'})`
                    }
                    icon="sparkles"
                    disabled={aiBusy}
                    onPress={() => handleRunAiStudioAction('create_new')}
                  />
                )}
                <PrimaryButton title="Close" variant="outline" onPress={() => setAiModal(false)} />
              </View>
              </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Event Details & Panchang Auto-Fill Modal */}
      <Modal visible={eventModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Program Details & Panchang</Text>
              {(
                [
                  ['artistName', 'Artist Name (કલાકાર)'],
                  ['heading', 'Heading / Jai Mantra'],
                  ['programTitle', 'Program Title (કાર્યક્રમ)'],
                  ['eventDate', 'Date (YYYY-MM-DD)'],
                  ['tithi', 'Gujarati Tithi / Panchang'],
                  ['venue', 'Venue / Temple'],
                  ['jyotPragatyaTime', 'Jyot Pragatya Time'],
                  ['santvaniStartTime', 'Santvani Start Time'],
                  ['contactNumber', 'Contact Number'],
                  ['socialHandle', 'Social Handle / Live'],
                ] as [keyof PosterEventFields, string][]
              ).map(([fieldKey, lbl]) => (
                <TextInput
                  key={fieldKey}
                  value={eventFields[fieldKey] || ''}
                  onChangeText={(v) => setEventFields((prev) => ({ ...prev, [fieldKey]: v }))}
                  placeholder={lbl}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                />
              ))}
              <View style={{ gap: 8, marginTop: 4 }}>
                <PrimaryButton title="Auto-Fill Gujarati Tithi & Vaar" icon="sunny" variant="outline" onPress={handleAutoFillTithi} />
                <PrimaryButton title="Insert Details Box on Canvas" icon="checkmark" onPress={applyEventFieldsToPoster} />
                <PrimaryButton title="Close" variant="outline" onPress={() => setEventModal(false)} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Layers Stack Drawer Modal */}
      <Modal visible={layersModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Layer Stack ({layers.length})</Text>
            <ScrollView style={{ maxHeight: 340 }}>
              {[...orderedLayers].reverse().map((l) => (
                <View key={l.id} style={[styles.layerRow, { borderColor: colors.border }]}>
                  <Pressable onPress={() => { setSelectedLayerId(l.id); setLayersModal(false); }} style={{ flex: 1 }}>
                    <Text style={{ color: selectedLayerId === l.id ? colors.primary : colors.text, fontWeight: '700' }}>
                      {l.name}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      {l.type.toUpperCase()} • z:{l.zIndex ?? 0} • {l.rotation}°
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => updateLayer(l.id, { visible: !l.visible })} style={{ padding: 6 }}>
                    <Ionicons name={l.visible ? 'eye' : 'eye-off'} size={18} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => updateLayer(l.id, { locked: !l.locked })} style={{ padding: 6 }}>
                    <Ionicons name={l.locked ? 'lock-closed' : 'lock-open'} size={18} color={l.locked ? colors.primary : colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => moveLayerZ(1, l.id)} style={{ padding: 6 }}>
                    <Ionicons name="arrow-up" size={16} color={colors.text} />
                  </Pressable>
                  <Pressable onPress={() => moveLayerZ(-1, l.id)} style={{ padding: 6 }}>
                    <Ionicons name="arrow-down" size={16} color={colors.text} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <PrimaryButton title="Done" variant="outline" onPress={() => setLayersModal(false)} />
          </View>
        </View>
      </Modal>

      {/* High-Res Export & Social Share Sheet */}
      <Modal visible={exportModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Export & Share Poster</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 14 }}>
              Target resolution: {fmt.exportW}×{fmt.exportH}px ({fmt.label})
            </Text>
            <View style={{ gap: 10 }}>
              <PrimaryButton title="Export HD PNG & Share Social" icon="download" onPress={() => handleExport('png')} />
              <PrimaryButton title="Export JPG (WhatsApp / Instagram)" icon="share-social" variant="secondary" onPress={() => handleExport('jpg')} />
              <PrimaryButton title="Save Draft Only" icon="save-outline" variant="outline" onPress={() => { setExportModal(false); void handleSaveDraft(); }} />
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setExportModal(false)} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  topBarWrapper: {
    backgroundColor: '#111322',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  topIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
  },
  topIconBtnCompact: {
    width: 30,
    height: 30,
    borderRadius: 8,
  },
  compactToolStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    paddingBottom: 6,
    paddingTop: 2,
    gap: 6,
  },
  compactToolBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  compactToolTxt: {
    color: '#E2E8F0',
    fontSize: 10.5,
    fontWeight: '700',
  },
  titleInputInline: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    padding: 0,
  },
  topSubText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '600',
  },
  savePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
  },
  savePillCompact: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  refreshAssetsBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 40,
  },
  savePillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  stageViewport: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    backgroundColor: '#0A0B14',
  },
  canvas: {
    width: '100%',
    borderRadius: 14,
    overflow: 'visible',
    elevation: 8,
  },
  gridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderLeftWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderStyle: 'dashed',
  },
  gridLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderStyle: 'dashed',
  },
  selectedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#131628',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  selectedLabel: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  miniActionBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inspectorTray: {
    maxHeight: 155,
    backgroundColor: '#111322',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  gradSwatch: {
    width: 48,
    height: 36,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  swatchLabel: {
    color: '#94A3B8',
    fontSize: 9,
    marginTop: 2,
    textAlign: 'center',
  },
  dotSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#475569',
  },
  bgPhotoBtn: {
    width: 58,
    height: 50,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  trayMicroLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  trayHint: {
    color: '#94A3B8',
    fontSize: 12,
    paddingVertical: 6,
  },
  darkInput: {
    backgroundColor: '#0B0D18',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    color: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
  },
  artTile: {
    width: 68,
    height: 56,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    gap: 3,
  },
  artTileText: {
    color: '#CBD5E1',
    fontSize: 9,
    fontWeight: '600',
  },
  bottomDock: {
    flexDirection: 'row',
    backgroundColor: '#090A12',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingVertical: 7,
    paddingHorizontal: 4,
  },
  dockTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  dockLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    borderRadius: 18,
    padding: 16,
    maxHeight: '86%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
    fontSize: 14,
  },
  layerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
});
