import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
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
import { copyPickedFileToAppStorage } from '@/utils/platformFile';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import { capturePosterSnapshot } from '@/utils/posterCapture';
import { PosterMotifSvg } from '@/components/poster/PosterMotifSvg';
import { AppHeader, Card, Chip, PrimaryButton } from '@/components/ui';
import { activityRepo } from '@/db/repositories/activityRepo';
import { posterRepo } from '@/db/repositories/posterRepo';
import { useAppStore } from '@/stores/useAppStore';
import { useTheme } from '@/theme/ThemeProvider';
import type { PosterEventFields, PosterFormatId, PosterLayer } from '@/types/models';
import { confirmAction } from '@/utils/confirmDialog';
import { safeJsonParse } from '@/utils/format';
import { generateUUID } from '@/utils/id';

const POSTER_FORMATS: Record<PosterFormatId, { label: string; ratio: number; exportW: number; exportH: number }> = {
  ig_portrait: { label: 'IG Portrait (1080×1350)', ratio: 1080 / 1350, exportW: 1080, exportH: 1350 },
  ig_story: { label: 'IG Story (1080×1920)', ratio: 1080 / 1920, exportW: 1080, exportH: 1920 },
  square: { label: 'Square (1080×1080)', ratio: 1, exportW: 1080, exportH: 1080 },
  fb_landscape: { label: 'Facebook (1200×630)', ratio: 1200 / 630, exportW: 1200, exportH: 630 },
  a4_print: { label: 'A4 Print (1240×1754)', ratio: 1240 / 1754, exportW: 1240, exportH: 1754 },
};

const GRADIENT_PRESETS: [string, [string, string]][] = [
  ['Royal Indigo', ['#1E1B4B', '#7C2D12']],
  ['Saffron Gold', ['#9A3412', '#F59E0B']],
  ['Midnight', ['#0F172A', '#312E81']],
  ['Crimson', ['#7F1D1D', '#D97706']],
  ['Emerald', ['#064E3B', '#1E1B4B']],
];

const MOTIFS: NonNullable<PosterLayer['motifId']>[] = [
  'jyot_diya',
  'harmonium',
  'tabla',
  'manjira',
  'ektaro',
  'temple_bell',
  'saffron_flag',
  'om_lotus',
];

const DEFAULT_EVENT_FIELDS: PosterEventFields = {
  artistName: 'સુર સાધક',
  programTitle: 'ભવ્ય સંતવાણી મહોત્સવ',
  eventDate: '',
  gujaratiDate: '',
  dayName: '',
  venue: '',
  address: '',
  startTime: '',
  jyotPragatyaTime: '',
  santvaniStartTime: '',
  guestNames: '',
  contactNumber: '',
  socialHandle: '',
};

function resolveFont(font?: PosterLayer['fontFamily']): string | undefined {
  if (font === 'noto_sans_gujarati') return 'NotoSansGujarati_700Bold';
  if (font === 'noto_serif_gujarati') return 'NotoSerifGujarati_700Bold';
  if (font === 'devanagari') return 'NotoSansDevanagari_400Regular';
  return undefined;
}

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

  useEffect(() => {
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
      setLayers([
        {
          id: generateUUID(),
          type: 'border',
          name: 'Gold Frame',
          x: 4,
          y: 4,
          width: 92,
          height: 92,
          rotation: 0,
          opacity: 0.9,
          visible: true,
          strokeColor: '#F59E0B',
          strokeWidth: 2,
        },
        {
          id: generateUUID(),
          type: 'text',
          name: 'Headline',
          x: 10,
          y: 18,
          width: 80,
          height: 15,
          rotation: 0,
          opacity: 1,
          visible: true,
          text: 'ભવ્ય સંતવાણી કાર્યક્રમ',
          fontSize: 26,
          fontFamily: 'noto_serif_gujarati',
          color: '#FCD34D',
          align: 'center',
        },
      ]);
    })();
  }, [templateId, posterId]);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;

  const updateSelected = (patch: Partial<PosterLayer>) => {
    if (!selectedLayerId) return;
    setLayers((prev) => prev.map((l) => (l.id === selectedLayerId ? { ...l, ...patch } : l)));
  };

  const addTextLayer = (text = 'નવું લખાણ / New Text') => {
    const id = generateUUID();
    setLayers((prev) => [
      ...prev,
      {
        id,
        type: 'text',
        name: 'Text Layer',
        x: 10,
        y: 44,
        width: 80,
        height: 12,
        rotation: 0,
        opacity: 1,
        visible: true,
        text,
        fontSize: 20,
        fontFamily: 'noto_sans_gujarati',
        color: '#FFFFFF',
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
        name: motifId,
        x: 40,
        y: 40,
        width: 20,
        height: 15,
        rotation: 0,
        opacity: 1,
        visible: true,
        motifId,
        color: '#FCD34D',
      },
    ]);
    setSelectedLayerId(id);
  };

  const addImageLayer = async (cropMode: 'cover' | 'circle' = 'circle') => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.9,
    });
    if (res.canceled || res.assets.length === 0) return;
    const id = generateUUID();
    setLayers((prev) => [
      ...prev,
      {
        id,
        type: 'image',
        name: 'Artist Photo',
        x: 32,
        y: 30,
        width: 36,
        height: 28,
        rotation: 0,
        opacity: 1,
        visible: true,
        imageUri: res.assets[0].uri,
        cropMode,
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
        name: 'Watermark',
        x: 10,
        y: 91,
        width: 80,
        height: 6,
        rotation: 0,
        opacity: 0.6,
        visible: true,
        text: eventFields.socialHandle || 'Sur Sangrah Studio',
        fontSize: 12,
        fontFamily: 'system_bold',
        color: '#FDE68A',
        align: 'center',
      },
    ]);
    setSelectedLayerId(id);
  };

  const applyEventFieldsToPoster = () => {
    const summaryText = [
      eventFields.eventDate ? `તા. ${eventFields.eventDate} (${eventFields.dayName})` : '',
      eventFields.gujaratiDate,
      eventFields.venue ? `સ્થળ: ${eventFields.venue}` : '',
      eventFields.jyotPragatyaTime ? `જ્યોત પ્રાગટ્ય: ${eventFields.jyotPragatyaTime}` : '',
      eventFields.santvaniStartTime ? `સંતવાણી: ${eventFields.santvaniStartTime}` : '',
      eventFields.contactNumber ? `સંપર્ક: ${eventFields.contactNumber}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    addTextLayer(summaryText || eventFields.programTitle);
    setEventModal(false);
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
        layers,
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
        if (snapshot.fileUri && (await Sharing.isAvailableAsync())) {
          await Sharing.shareAsync(snapshot.fileUri);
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

  const canvasRatio = POSTER_FORMATS[formatId].ratio;
  const canvasWidth = 310;
  const canvasHeight = Math.min(440, Math.round(canvasWidth / canvasRatio));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <AppHeader
        title="Poster Editor"
        subtitle={POSTER_FORMATS[formatId].label}
        showBack
        rightAction={
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Pressable onPress={handleSaveDraft} style={[styles.hdrBtn, { backgroundColor: colors.surfaceMuted }]}>
              <Ionicons name="save-outline" size={18} color={colors.text} />
            </Pressable>
            <Pressable onPress={() => handleExport('png')} style={[styles.hdrBtn, { backgroundColor: colors.primary }]}>
              <Ionicons name="download-outline" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        }
      />

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 60 }}>
        {/* Canvas Preview */}
        <View style={{ alignItems: 'center', marginBottom: 14 }}>
          <View
            ref={canvasRef}
            collapsable={false}
            style={[styles.canvas, { width: canvasWidth, height: canvasHeight }]}
          >
            <LinearGradient colors={gradient} style={StyleSheet.absoluteFill} />

            {layers
              .filter((l) => l.visible)
              .map((layer) => {
                const isSelected = layer.id === selectedLayerId;
                return (
                  <Pressable
                    key={layer.id}
                    onPress={() => setSelectedLayerId(layer.id)}
                    style={[
                      styles.layerBox,
                      {
                        left: `${layer.x}%`,
                        top: `${layer.y}%`,
                        width: `${layer.width}%`,
                        height: `${layer.height}%`,
                        opacity: layer.opacity,
                        transform: [{ rotate: `${layer.rotation}deg` }],
                        borderWidth: isSelected ? 1.5 : layer.type === 'border' ? layer.strokeWidth || 2 : 0,
                        borderColor: isSelected ? '#38BDF8' : layer.strokeColor || '#F59E0B',
                        borderRadius: layer.type === 'border' ? 10 : 0,
                      },
                    ]}
                  >
                    {layer.type === 'text' || layer.type === 'watermark' ? (
                      <Text
                        style={{
                          color: layer.color || '#FFFFFF',
                          fontSize: layer.fontSize || 20,
                          textAlign: layer.align || 'center',
                          fontFamily: resolveFont(layer.fontFamily),
                          fontWeight: '700',
                        }}
                      >
                        {layer.text}
                      </Text>
                    ) : layer.type === 'image' && layer.imageUri ? (
                      <Image
                        source={{ uri: layer.imageUri }}
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: layer.cropMode === 'circle' ? 999 : 10,
                          resizeMode: 'cover',
                        }}
                      />
                    ) : layer.type === 'motif' && layer.motifId ? (
                      <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
                        <PosterMotifSvg motifId={layer.motifId} color={layer.color || '#FCD34D'} size={44} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
          </View>
        </View>

        {/* Format & Background */}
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
          <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>Add Elements & Event Details</Text>
          <View style={styles.toolWrap}>
            <Chip label="+ Text" onPress={() => addTextLayer()} />
            <Chip label="+ Artist Photo" onPress={() => addImageLayer('circle')} />
            <Chip label="+ Event Info" onPress={() => setEventModal(true)} />
            <Chip label="+ Watermark" onPress={addWatermarkLayer} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
            {MOTIFS.map((m) => (
              <Chip key={m} label={`+ ${m.replace('_', ' ')}`} onPress={() => addMotifLayer(m)} />
            ))}
          </ScrollView>
        </Card>

        {/* Selected Layer Inspector */}
        {selectedLayer ? (
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ color: colors.primary, fontWeight: '800' }}>Editing: {selectedLayer.name}</Text>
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
                      ['noto_sans_gujarati', 'Noto Sans Guj'],
                      ['noto_serif_gujarati', 'Noto Serif Guj'],
                      ['devanagari', 'Hindi'],
                      ['system_bold', 'System Bold'],
                    ] as [NonNullable<PosterLayer['fontFamily']>, string][]
                  ).map(([ff, lbl]) => (
                    <Chip key={ff} label={lbl} selected={selectedLayer.fontFamily === ff} onPress={() => updateSelected({ fontFamily: ff })} />
                  ))}
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                  {['#FFFFFF', '#FCD34D', '#FB923C', '#1E1B4B', '#F87171'].map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => updateSelected({ color: c })}
                      style={[styles.swatch, { backgroundColor: c, borderColor: selectedLayer.color === c ? colors.primary : colors.border }]}
                    />
                  ))}
                </View>
              </>
            ) : null}

            {/* Position / Size / Rotation Nudges */}
            <View style={styles.nudgeRow}>
              <Chip label="Left" onPress={() => updateSelected({ x: Math.max(0, selectedLayer.x - 4) })} />
              <Chip label="Right" onPress={() => updateSelected({ x: Math.min(88, selectedLayer.x + 4) })} />
              <Chip label="Up" onPress={() => updateSelected({ y: Math.max(0, selectedLayer.y - 4) })} />
              <Chip label="Down" onPress={() => updateSelected({ y: Math.min(88, selectedLayer.y + 4) })} />
              <Chip label="Rotate +15°" onPress={() => updateSelected({ rotation: (selectedLayer.rotation + 15) % 360 })} />
              {selectedLayer.fontSize ? (
                <>
                  <Chip label="Size-" onPress={() => updateSelected({ fontSize: Math.max(10, (selectedLayer.fontSize || 18) - 2) })} />
                  <Chip label="Size+" onPress={() => updateSelected({ fontSize: Math.min(44, (selectedLayer.fontSize || 18) + 2) })} />
                </>
              ) : null}
            </View>
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <PrimaryButton title="Export PNG" icon="image" onPress={() => handleExport('png')} style={{ flex: 1 }} />
          <PrimaryButton title="Export JPEG" icon="share" variant="secondary" onPress={() => handleExport('jpg')} style={{ flex: 1 }} />
        </View>
      </ScrollView>

      {/* Event Info Form Modal */}
      <Modal visible={eventModal} animationType="slide" onRequestClose={() => setEventModal(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <AppHeader
            title="Event Information"
            rightAction={
              <Pressable onPress={() => setEventModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            }
          />
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            {(
              [
                ['artistName', 'Artist Name'],
                ['programTitle', 'Program Title'],
                ['eventDate', 'Event Date'],
                ['gujaratiDate', 'Gujarati Tithi / Date'],
                ['dayName', 'Day (વાર)'],
                ['venue', 'Venue'],
                ['address', 'Address'],
                ['jyotPragatyaTime', 'Jyot Pragatya Time'],
                ['santvaniStartTime', 'Santvani Start Time'],
                ['guestNames', 'Guest Names'],
                ['contactNumber', 'Contact Number'],
                ['socialHandle', 'Social Media Handle'],
              ] as [keyof PosterEventFields, string][]
            ).map(([k, lbl]) => (
              <TextInput
                key={k}
                value={eventFields[k]}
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
  canvas: { borderRadius: 12, overflow: 'hidden', elevation: 5, position: 'relative' },
  layerBox: { position: 'absolute', justifyContent: 'center' },
  toolWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
  nudgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
});
