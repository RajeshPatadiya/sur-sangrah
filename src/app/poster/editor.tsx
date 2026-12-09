import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import { InteractivePosterLayer } from '@/components/poster/InteractivePosterLayer';
import { AppHeader, Card, Chip, PrimaryButton } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { posterRepo } from '@/db/repositories/posterRepo';
import { getGujaratiPanchangForYmd } from '@/services/gujaratiPanchang';
import {
  buildDevotionalPrompt,
  buildThemedPosterPreset,
  DEVOTIONAL_AI_PROMPTS,
  generatePosterBackdropWithAi,
  type PosterThemePresetId,
} from '@/services/posterAiService';
import { secureBackendCredentials } from '@/services/storageBackends/secureBackendCredentials';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PosterEventFields, PosterFormatId, PosterLayer } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';
import { safeJsonParse } from '@/utils/format';
import { generateUUID } from '@/utils/id';
import { copyPickedFileToAppStorage } from '@/utils/platformFile';
import { capturePosterSnapshot } from '@/utils/posterCapture';

const POSTER_FORMATS: Record<PosterFormatId, { label: string; ratio: number; exportW: number; exportH: number }> = {
  ig_portrait: { label: 'IG Portrait (1080×1350)', ratio: 1080 / 1350, exportW: 1080, exportH: 1350 },
  ig_story: { label: 'IG Story (1080×1920)', ratio: 1080 / 1920, exportW: 1080, exportH: 1920 },
  square: { label: 'Square (1080×1080)', ratio: 1, exportW: 1080, exportH: 1080 },
  fb_landscape: { label: 'Facebook (1200×630)', ratio: 1200 / 630, exportW: 1200, exportH: 630 },
  a4_print: { label: 'A4 Print (1240×1754)', ratio: 1240 / 1754, exportW: 1240, exportH: 1754 },
};

const GRADIENT_PRESETS: [string, [string, string]][] = [
  ['Royal Indigo', ['#1E1B4B', '#7C2D12']],
  ['Ramapir Saffron', ['#9A3412', '#F59E0B']],
  ['33 Jyot Sanctum', ['#31102F', '#B45309']],
  ['Shradhanjali Calm', ['#1F2937', '#78350F']],
  ['Midnight Stage', ['#0F172A', '#312E81']],
  ['Emerald Bhajan', ['#064E3B', '#1E1B4B']],
];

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

const GLOW_SWATCHES = ['#FCD34D', '#EA580C', '#FFFFFF', '#F43F5E', '#38BDF8'];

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
  socialHandle: '',
};

export default function PosterEditorScreen() {
  const { templateId, posterId } = useLocalSearchParams<{ templateId?: string; posterId?: string }>();
  const { colors } = useTheme();
  const bumpRevision = useAppStore((s) => s.bumpRevision);
  const canvasRef = useRef<React.ComponentRef<typeof View>>(null);

  const [currentPosterId, setCurrentPosterId] = useState<string | undefined>(posterId);
  const [title, setTitle] = useState('Santvani Event Poster');
  const [category, setCategory] = useState('santvani');
  const [formatId, setFormatId] = useState<PosterFormatId>('ig_portrait');
  const [gradient, setGradient] = useState<[string, string]>(['#1E1B4B', '#7C2D12']);
  const [layers, setLayers] = useState<PosterLayer[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [eventFields, setEventFields] = useState<PosterEventFields>(DEFAULT_EVENT_FIELDS);

  const [eventModal, setEventModal] = useState(false);
  const [aiModal, setAiModal] = useState(false);
  const [layersModal, setLayersModal] = useState(false);
  const [aiPresetId, setAiPresetId] = useState<PosterThemePresetId>('ramapir_santvani');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [openAiKey, setOpenAiKey] = useState('');

  useEffect(() => {
    secureBackendCredentials.getOpenAiApiKey().then(setOpenAiKey).catch(() => undefined);
    (async () => {
      if (posterId) {
        const existing = await posterRepo.getPosterById(posterId);
        if (existing) {
          setCurrentPosterId(existing.id);
          setTitle(existing.title);
          setCategory(existing.category);
          setFormatId(existing.formatId);
          setGradient(safeJsonParse<[string, string]>(existing.gradientColorsJson, ['#1E1B4B', '#7C2D12']));
          setLayers(safeJsonParse<PosterLayer[]>(existing.layersJson, []));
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
          setFormatId(tpl.formatId);
          setGradient(tpl.gradientColors);
          setLayers(safeJsonParse<PosterLayer[]>(tpl.layersJson, []));
          setEventFields(safeJsonParse<PosterEventFields>(tpl.defaultEventFieldsJson, DEFAULT_EVENT_FIELDS));
          return;
        }
      }
      const preset = buildThemedPosterPreset({
        presetId: 'ramapir_santvani',
        fields: DEFAULT_EVENT_FIELDS,
      });
      setGradient(preset.gradient);
      setLayers(preset.layers);
      setEventFields(preset.updatedFields);
    })();
  }, [templateId, posterId]);

  const orderedLayers = [...layers].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;

  const updateLayer = (id: string, patch: Partial<PosterLayer>) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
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
    }
  ) => {
    const id = generateUUID();
    setLayers((prev) => [
      ...prev,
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
      },
    ]);
    setSelectedLayerId(id);
  };

  const addMotifLayer = (motifId: NonNullable<PosterLayer['motifId']>) => {
    const id = generateUUID();
    setLayers((prev) => [
      ...prev,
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
    ]);
    setSelectedLayerId(id);
  };

  const addShapeLayer = (shapeKind: PosterLayer['shapeKind'] = 'rounded') => {
    const id = generateUUID();
    setLayers((prev) => [
      ...prev,
      {
        id,
        type: 'shape',
        name: `${shapeKind} Theme Box`,
        x: 12,
        y: 72,
        width: 76,
        height: 16,
        rotation: 0,
        opacity: 0.9,
        visible: true,
        zIndex: nextZ(),
        shapeKind,
        fillColor: 'rgba(15, 12, 29, 0.55)',
        strokeColor: '#FCD34D',
        strokeWidth: 1.5,
      },
    ]);
    setSelectedLayerId(id);
  };

  const addImageLayer = async (
    cropMode: PosterLayer['cropMode'] = 'cutout_glow',
    isLogoLayer = false
  ) => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.92,
    });
    if (res.canceled || res.assets.length === 0) return;

    const stored = await copyPickedFileToAppStorage(
      'posters_assets',
      `${isLogoLayer ? 'logo' : 'artist'}_${Date.now()}.png`,
      res.assets[0].uri
    );

    const id = generateUUID();
    setLayers((prev) => [
      ...prev,
      {
        id,
        type: 'image',
        name: isLogoLayer ? 'Artist Own Logo' : 'Artist Cutout Photo',
        x: isLogoLayer ? 76 : 30,
        y: isLogoLayer ? 6 : 36,
        width: isLogoLayer ? 18 : 40,
        height: isLogoLayer ? 12 : 30,
        rotation: 0,
        opacity: 1,
        visible: true,
        zIndex: nextZ(),
        imageUri: stored.uri,
        cropMode,
        isLogoLayer,
        faceGlowColor: isLogoLayer ? undefined : '#FCD34D',
        faceGlowRadius: isLogoLayer ? 0 : 18,
      },
    ]);
    setSelectedLayerId(id);
  };

  const addWatermarkLayer = () => {
    const id = generateUUID();
    setLayers((prev) => [
      ...prev,
      {
        id,
        type: 'watermark',
        name: 'Social / Brand Watermark',
        x: 10,
        y: 91,
        width: 80,
        height: 6,
        rotation: 0,
        opacity: 0.78,
        visible: true,
        zIndex: nextZ(),
        text: eventFields.socialHandle || 'Sur Sangrah Studio',
        fontSize: 12,
        fontFamily: 'system_bold',
        color: '#FDE68A',
        align: 'center',
      },
    ]);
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
    setGradient(built.gradient);
    setLayers(built.layers);
    setEventFields(built.updatedFields);
    setTitle(`${built.updatedFields.posterThemeName || 'Devotional'} Poster`);
  };

  const handleGenerateAiPoster = async (useOpenAiApi: boolean) => {
    setAiBusy(true);
    try {
      if (useOpenAiApi && openAiKey.trim()) {
        await secureBackendCredentials.saveOpenAiApiKey(openAiKey.trim());
      }
      const res = await generatePosterBackdropWithAi({
        presetId: aiPresetId,
        customPrompt: aiPrompt,
        fields: eventFields,
        useOpenAiApi,
      });
      applyThemePreset(aiPresetId, res.imageUri);
      setAiModal(false);
      Alert.alert(
        res.usedOpenAi ? 'ChatGPT / DALL-E Art Ready' : 'In-House AI Theme Applied',
        res.usedOpenAi
          ? 'Generated high-res AI backdrop with ChatGPT Image API and arranged devotional layers!'
          : 'Generated devotional mandala backdrop and editable Canva-style layer stack.'
      );
    } catch (err) {
      Alert.alert('AI Image Error', err instanceof Error ? err.message : 'Unable to generate AI image.');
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
      y: 74,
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
    Alert.alert('Draft Saved', 'Poster draft saved locally and queued for Google Drive.');
  };

  const handleExport = async (format: 'png' | 'jpg') => {
    if (!canvasRef.current) return;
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
          Alert.alert('Exported', `Exported high-resolution ${format.toUpperCase()} (${dims.exportW}×${dims.exportH}).`);
        }
        return;
      }

      const stored = await copyPickedFileToAppStorage('posters_exported', `poster_${Date.now()}.${format}`, snapshot.tempUri);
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
        Alert.alert('Exported', `Saved ${format.toUpperCase()} poster (${dims.exportW}×${dims.exportH}).`);
      }
    } catch (err) {
      Alert.alert('Export Error', err instanceof Error ? err.message : 'Unable to export poster.');
    }
  };

  const handleOpenInCanva = async () => {
    await Linking.openURL('https://www.canva.com/create/posters/').catch(() => undefined);
  };

  const shiftZOrder = (id: string, dir: 1 | -1) => {
    const idx = orderedLayers.findIndex((l) => l.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= orderedLayers.length) return;
    const copy = orderedLayers.map((l, i) => ({ ...l, zIndex: i }));
    const a = copy[idx].zIndex;
    copy[idx].zIndex = copy[swapIdx].zIndex;
    copy[swapIdx].zIndex = a;
    setLayers(copy);
  };

  const canvasRatio = POSTER_FORMATS[formatId].ratio;
  const canvasWidth = 320;
  const canvasHeight = Math.min(460, Math.round(canvasWidth / canvasRatio));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Poster Designer Studio"
        subtitle={`${orderedLayers.length} layers • Drag / Pinch / Calligraphy`}
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Pressable
              onPress={() => setLayersModal(true)}
              style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Manage Layers"
            >
              <Ionicons name="layers-outline" size={18} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={handleSaveDraft}
              style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}
              accessibilityLabel="Save Draft"
            >
              <Ionicons name="save-outline" size={18} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={() => handleExport('png')}
              style={[styles.hdrBtn, { backgroundColor: colors.primary }]}
              accessibilityLabel="Export PNG"
            >
              <Ionicons name="download-outline" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        }
      />

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 70 }}>
        {/* Devotional Theme Presets */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
          {DEVOTIONAL_AI_PROMPTS.map((preset) => (
            <Chip
              key={preset.id}
              label={preset.label}
              selected={eventFields.posterThemeName === preset.label}
              color={preset.gradient[0]}
              onPress={() => applyThemePreset(preset.id)}
            />
          ))}
        </ScrollView>

        {/* Interactive Multi-Layer Canvas */}
        <View style={{ alignItems: 'center', marginBottom: 14 }}>
          <View
            ref={canvasRef}
            collapsable={false}
            style={[styles.canvas, { width: canvasWidth, height: canvasHeight }]}
          >
            <LinearGradient colors={gradient} style={StyleSheet.absoluteFill} />

            {orderedLayers
              .filter((l) => l.visible)
              .map((layer) => (
                <InteractivePosterLayer
                  key={layer.id}
                  layer={layer}
                  canvasWidth={canvasWidth}
                  canvasHeight={canvasHeight}
                  isSelected={layer.id === selectedLayerId}
                  onSelect={setSelectedLayerId}
                  onCommitTransform={updateLayer}
                />
              ))}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
            Drag any layer to move • Pinch to resize • Tap to customize font, cutout & glow
          </Text>
        </View>

        {/* AI Studio & Canva Actions */}
        <Card>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14, marginBottom: 8 }}>
            AI Poster Generator & External Design Tools
          </Text>
          <View style={styles.toolWrap}>
            <PrimaryButton
              title="AI Devotional / ChatGPT Art"
              icon="sparkles"
              onPress={() => {
                setAiPrompt(buildDevotionalPrompt(aiPresetId, eventFields));
                setAiModal(true);
              }}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title="Open in Canva"
              icon="color-palette-outline"
              variant="outline"
              onPress={handleOpenInCanva}
            />
          </View>
        </Card>

        {/* Formats & Background Gradients */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
          {(Object.keys(POSTER_FORMATS) as PosterFormatId[]).map((fid) => (
            <Chip key={fid} label={POSTER_FORMATS[fid].label} selected={formatId === fid} onPress={() => setFormatId(fid)} />
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {GRADIENT_PRESETS.map(([lbl, grad]) => (
            <Chip key={lbl} label={lbl} selected={gradient[0] === grad[0]} color={grad[0]} onPress={() => setGradient(grad)} />
          ))}
        </ScrollView>

        {/* Add Elements Toolbar */}
        <Card>
          <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 8 }}>
            Add Layers (Calligraphy, Cutouts, Logos & Motifs)
          </Text>
          <View style={styles.toolWrap}>
            <Chip
              label="+ Guj Calligraphy"
              selected
              onPress={() =>
                addTextLayer('શ્રી રામાપીર સંતવાણી', {
                  name: 'Gujarati Calligraphy',
                  fontFamily: 'gujarati_calligraphy',
                  fontSize: 22,
                  color: '#FCD34D',
                })
              }
            />
            <Chip
              label="+ Artist Calligraphy"
              onPress={() =>
                addTextLayer(eventFields.artistName || 'Artist Name', {
                  name: 'Artist Calligraphy',
                  fontFamily: 'english_calligraphy',
                  fontSize: 22,
                  color: '#FDE047',
                })
              }
            />
            <Chip label="+ Photo Cutout & Glow" onPress={() => void addImageLayer('cutout_glow', false)} />
            <Chip label="+ Artist Logo" onPress={() => void addImageLayer('contain', true)} />
            <Chip label="+ Event Info & Tithi" onPress={() => setEventModal(true)} />
            <Chip label="+ Theme Card Box" onPress={() => addShapeLayer('rounded')} />
            <Chip label="+ Social Watermark" onPress={addWatermarkLayer} />
            <Chip label="+ Plain Text" onPress={() => addTextLayer()} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
            {MOTIFS.map((m) => (
              <Chip key={m} label={`+ ${m.replace(/_/g, ' ')}`} onPress={() => addMotifLayer(m)} />
            ))}
          </ScrollView>
        </Card>

        {/* Selected Layer Inspector */}
        {selectedLayer ? (
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ color: colors.primary, fontWeight: '800' }}>
                Layer: {selectedLayer.name} {selectedLayer.locked ? '🔒' : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <Pressable onPress={() => updateSelected({ locked: !selectedLayer.locked })}>
                  <Ionicons
                    name={selectedLayer.locked ? 'lock-closed' : 'lock-open-outline'}
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>
                <Pressable onPress={() => shiftZOrder(selectedLayer.id, -1)}>
                  <Ionicons name="arrow-down-circle-outline" size={19} color={colors.textSecondary} />
                </Pressable>
                <Pressable onPress={() => shiftZOrder(selectedLayer.id, 1)}>
                  <Ionicons name="arrow-up-circle-outline" size={19} color={colors.textSecondary} />
                </Pressable>
                <Pressable
                  onPress={async () => {
                    const ok = await confirmAction({
                      title: 'Remove Layer?',
                      message: `Remove "${selectedLayer.name}" layer from this poster?`,
                      confirmLabel: 'Remove',
                      destructive: true,
                    });
                    if (!ok) return;
                    setLayers((prev) => prev.filter((l) => l.id !== selectedLayer.id));
                    setSelectedLayerId(null);
                  }}
                >
                  <Ionicons name="trash-outline" size={19} color={colors.danger} />
                </Pressable>
              </View>
            </View>

            {selectedLayer.type === 'text' || selectedLayer.type === 'watermark' ? (
              <>
                <TextInput
                  value={selectedLayer.text}
                  onChangeText={(v) => updateSelected({ text: v })}
                  multiline
                  style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                  {(
                    [
                      ['gujarati_calligraphy', 'Guj Calligraphy'],
                      ['english_calligraphy', 'English Calligraphy'],
                      ['noto_serif_gujarati', 'Serif Gujarati'],
                      ['noto_sans_gujarati', 'Sans Gujarati'],
                      ['devanagari', 'Hindi'],
                      ['system_bold', 'Bold'],
                    ] as [NonNullable<PosterLayer['fontFamily']>, string][]
                  ).map(([ff, lbl]) => (
                    <Chip key={ff} label={lbl} selected={selectedLayer.fontFamily === ff} onPress={() => updateSelected({ fontFamily: ff })} />
                  ))}
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                  {['#FFFFFF', '#FCD34D', '#FB923C', '#F43F5E', '#1E1B4B'].map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => updateSelected({ color: c })}
                      style={[styles.swatch, { backgroundColor: c, borderColor: selectedLayer.color === c ? colors.primary : colors.border }]}
                    />
                  ))}
                </View>
              </>
            ) : null}

            {selectedLayer.type === 'image' ? (
              <View style={{ marginTop: 6, gap: 8 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Photo Cutout Frame & Face Glow Halo
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {(
                    [
                      ['cutout_glow', 'Glow Cutout'],
                      ['circle', 'Circle'],
                      ['arch', 'Temple Arch'],
                      ['cover', 'Full Rect'],
                      ['contain', 'Logo Fit'],
                    ] as [NonNullable<PosterLayer['cropMode']>, string][]
                  ).map(([cm, lbl]) => (
                    <Chip key={cm} label={lbl} selected={selectedLayer.cropMode === cm} onPress={() => updateSelected({ cropMode: cm })} />
                  ))}
                </ScrollView>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Chip
                    label={selectedLayer.faceGlowRadius ? 'Face Glow ON' : 'No Glow'}
                    selected={Boolean(selectedLayer.faceGlowRadius)}
                    onPress={() =>
                      updateSelected({
                        faceGlowRadius: selectedLayer.faceGlowRadius ? 0 : 20,
                        faceGlowColor: selectedLayer.faceGlowColor || '#FCD34D',
                      })
                    }
                  />
                  {GLOW_SWATCHES.map((gc) => (
                    <Pressable
                      key={gc}
                      onPress={() => updateSelected({ faceGlowColor: gc, faceGlowRadius: selectedLayer.faceGlowRadius || 18 })}
                      style={[
                        styles.swatch,
                        { backgroundColor: gc, borderColor: selectedLayer.faceGlowColor === gc ? colors.primary : colors.border },
                      ]}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {/* Position / Size / Rotation / Opacity Nudges */}
            <View style={styles.nudgeRow}>
              <Chip label="Left" onPress={() => updateSelected({ x: Math.max(0, selectedLayer.x - 3) })} />
              <Chip label="Right" onPress={() => updateSelected({ x: Math.min(90, selectedLayer.x + 3) })} />
              <Chip label="Up" onPress={() => updateSelected({ y: Math.max(0, selectedLayer.y - 3) })} />
              <Chip label="Down" onPress={() => updateSelected({ y: Math.min(90, selectedLayer.y + 3) })} />
              <Chip label="Rotate +15°" onPress={() => updateSelected({ rotation: (selectedLayer.rotation + 15) % 360 })} />
              <Chip
                label={`Opacity ${Math.round(selectedLayer.opacity * 100)}%`}
                onPress={() =>
                  updateSelected({
                    opacity: selectedLayer.opacity <= 0.35 ? 1 : Number((selectedLayer.opacity - 0.2).toFixed(2)),
                  })
                }
              />
              {selectedLayer.fontSize ? (
                <>
                  <Chip label="Size-" onPress={() => updateSelected({ fontSize: Math.max(10, (selectedLayer.fontSize || 18) - 2) })} />
                  <Chip label="Size+" onPress={() => updateSelected({ fontSize: Math.min(52, (selectedLayer.fontSize || 18) + 2) })} />
                </>
              ) : null}
            </View>
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <PrimaryButton title="Export High-Res PNG" icon="image" onPress={() => handleExport('png')} style={{ flex: 1 }} />
          <PrimaryButton title="Export JPEG" icon="share" variant="secondary" onPress={() => handleExport('jpg')} style={{ flex: 1 }} />
        </View>
      </ScrollView>

      {/* AI Devotional & ChatGPT Image Studio Modal */}
      <Modal visible={aiModal} animationType="slide" onRequestClose={() => setAiModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="AI Devotional Backdrop & ChatGPT Art"
            subtitle="Pre-saved Prompts • In-House SVG + OpenAI DALL-E 3"
            rightAction={
              <Pressable onPress={() => setAiModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12 }}>
              1. Pick Pre-Saved Devotional Theme Prompt
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {DEVOTIONAL_AI_PROMPTS.map((p) => (
                <Chip
                  key={p.id}
                  label={p.label}
                  selected={aiPresetId === p.id}
                  onPress={() => {
                    setAiPresetId(p.id);
                    setAiPrompt(buildDevotionalPrompt(p.id, eventFields));
                  }}
                />
              ))}
            </ScrollView>

            <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12 }}>
              2. Customize Prompt
            </Text>
            <TextInput
              value={aiPrompt}
              onChangeText={setAiPrompt}
              multiline
              numberOfLines={4}
              style={[styles.input, { minHeight: 95, color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 12 }}>
              3. Optional OpenAI / ChatGPT API Key (For Photo-Realistic DALL-E 3 Backdrops)
            </Text>
            <TextInput
              value={openAiKey}
              onChangeText={setOpenAiKey}
              placeholder="sk-... (optional, stored securely on device)"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />

            {aiBusy ? (
              <View style={{ alignItems: 'center', padding: 14 }}>
                <ActivityIndicator color={colors.primary} size="large" />
              </View>
            ) : (
              <>
                <PrimaryButton
                  title="Generate Free In-House Devotional Art & Layout"
                  icon="color-wand"
                  onPress={() => void handleGenerateAiPoster(false)}
                />
                <PrimaryButton
                  title="Generate with ChatGPT / DALL-E 3 Image API"
                  icon="sparkles"
                  variant="secondary"
                  disabled={!openAiKey.trim()}
                  onPress={() => void handleGenerateAiPoster(true)}
                />
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Layer Stack Manager Modal */}
      <Modal visible={layersModal} transparent animationType="slide" onRequestClose={() => setLayersModal(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={[styles.sheetCard, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              Layer Stack ({orderedLayers.length})
            </Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {[...orderedLayers].reverse().map((l) => (
                <View key={l.id} style={[styles.layerRow, { borderBottomColor: colors.border }]}>
                  <Pressable
                    onPress={() => {
                      setSelectedLayerId(l.id);
                      setLayersModal(false);
                    }}
                    style={{ flex: 1 }}
                  >
                    <Text style={{ color: l.id === selectedLayerId ? colors.primary : colors.text, fontWeight: '700' }}>
                      {l.name}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      {l.type} • {Math.round(l.width)}×{Math.round(l.height)}%
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => updateLayer(l.id, { visible: !l.visible })} style={{ padding: 6 }}>
                    <Ionicons name={l.visible ? 'eye-outline' : 'eye-off-outline'} size={18} color={colors.text} />
                  </Pressable>
                  <Pressable onPress={() => updateLayer(l.id, { locked: !l.locked })} style={{ padding: 6 }}>
                    <Ionicons name={l.locked ? 'lock-closed' : 'lock-open-outline'} size={18} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => shiftZOrder(l.id, 1)} style={{ padding: 6 }}>
                    <Ionicons name="arrow-up" size={18} color={colors.primary} />
                  </Pressable>
                  <Pressable onPress={() => shiftZOrder(l.id, -1)} style={{ padding: 6 }}>
                    <Ionicons name="arrow-down" size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <PrimaryButton title="Done" onPress={() => setLayersModal(false)} />
          </View>
        </View>
      </Modal>

      {/* Event Info Form Modal */}
      <Modal visible={eventModal} animationType="slide" onRequestClose={() => setEventModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Event & Poster Theme Fields"
            rightAction={
              <Pressable onPress={() => setEventModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            <PrimaryButton
              title="Auto-Fill Gujarati Tithi from Panchang"
              icon="calendar"
              variant="outline"
              onPress={handleAutoFillTithi}
            />
            {(
              [
                ['heading', 'Heading (e.g. || જય શ્રી રામાપીર ||)'],
                ['programTitle', 'Main Title'],
                ['subtitle', 'Subtitle'],
                ['artistName', 'Artist Name'],
                ['eventDate', 'Event Date (YYYY-MM-DD)'],
                ['gujaratiDate', 'Gujarati Month & Tithi'],
                ['tithi', 'Full Panchang Tithi'],
                ['dayName', 'Day (વાર)'],
                ['venue', 'Venue Name'],
                ['address', 'Location / Address'],
                ['jyotPragatyaTime', 'Jyot Pragatya Time'],
                ['santvaniStartTime', 'Santvani Start Time'],
                ['guestNames', 'Guest Names'],
                ['contactNumber', 'Contact Number'],
                ['socialHandle', 'Social Media Handle'],
                ['dateTheme', 'Date Styling Note'],
                ['locationTheme', 'Location Styling Note'],
                ['socialTheme', 'Social Handle Styling Note'],
              ] as [keyof PosterEventFields, string][]
            ).map(([k, lbl]) => (
              <TextInput
                key={k}
                value={eventFields[k] || ''}
                onChangeText={(v) => setEventFields((f) => ({ ...f, [k]: v }))}
                placeholder={lbl}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
              />
            ))}
            <PrimaryButton title="Insert Event Block into Poster" onPress={applyEventFieldsToPoster} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  canvas: { borderRadius: 14, overflow: 'hidden', elevation: 6, position: 'relative' },
  toolWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
  nudgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end', padding: 12 },
  sheetCard: { borderRadius: 20, padding: 16, gap: 10, maxWidth: 520, width: '100%', alignSelf: 'center' },
  layerRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
});
