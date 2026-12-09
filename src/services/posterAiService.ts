import { getGujaratiPanchangForYmd } from './gujaratiPanchang';
import { secureBackendCredentials } from './storageBackends/secureBackendCredentials';
import type { PosterEventFields, PosterLayer } from '@/types/models';
import { generateUUID } from '@/utils/id';

export type PosterThemePresetId =
  | 'ramapir_santvani'
  | 'thirty_three_jyot'
  | 'bhajan_sandhya'
  | 'diwa_jyot'
  | 'shradhanjali';

export interface DevotionalPromptPreset {
  id: PosterThemePresetId;
  label: string;
  gujTitle: string;
  gradient: [string, string];
  accent: string;
  motif: NonNullable<PosterLayer['motifId']>;
  basePrompt: string;
}

export const DEVOTIONAL_AI_PROMPTS: DevotionalPromptPreset[] = [
  {
    id: 'ramapir_santvani',
    label: 'Ramapir Santvani',
    gujTitle: 'શ્રી રામાપીર સંતવાણી મહોત્સવ',
    gradient: ['#1E1B4B', '#9A3412'],
    accent: '#FCD34D',
    motif: 'ramapir_ghodo',
    basePrompt:
      'Regal Indian devotional Ramapir Santvani event poster backdrop, glowing five-color saffron Nishan temple arch, sacred glowing jyot lamps, golden lotus mandala ornaments, deep cosmic indigo to warm amber lighting, leave clean center space for Gujarati typography, no random text.',
  },
  {
    id: 'thirty_three_jyot',
    label: '33 Jyot Paath',
    gujTitle: 'શ્રી ૩૩ જ્યોત પાઠ મહોત્સવ',
    gradient: ['#31102F', '#B45309'],
    accent: '#FDE047',
    motif: 'thirty_three_jyot',
    basePrompt:
      'Sacred 33 Jyot Paath devotional backdrop, symmetrical circular array of thirty-three illuminated brass ghee diya lamps radiating warm divine golden glow against deep maroon and indigo temple Sanctum, marigold garlands along top border, clean typography safe zone, no text.',
  },
  {
    id: 'bhajan_sandhya',
    label: 'Bhajan Sandhya',
    gujTitle: 'ભવ્ય ભજન સંધ્યા',
    gradient: ['#0F172A', '#4338CA'],
    accent: '#FBBF24',
    motif: 'jyot_diya',
    basePrompt:
      'Indian classical Bhajan Sandhya concert poster backdrop, warm golden stage spotlights, silhouette of harmonium and tabla at lower corners, glowing saffron mandala halo behind artist portrait zone, royal midnight blue and gold gradient, clean space for Gujarati calligraphy, no embedded text.',
  },
  {
    id: 'diwa_jyot',
    label: 'Diwa & Jyot Utsav',
    gujTitle: 'દિવા તથા જ્યોત પ્રાગટ્ય મહોત્સવ',
    gradient: ['#7C2D12', '#F59E0B'],
    accent: '#FEF08A',
    motif: 'om_lotus',
    basePrompt:
      'Radiant Hindu devotional Diwa & Akhand Jyot festival poster backdrop, ornate golden Panchadhatu lamp flame foreground glow, saffron velvet curtain drapes, floating bokeh light sparks, ornate Gujarati toran border, clean center space, no embedded text.',
  },
  {
    id: 'shradhanjali',
    label: 'Shradhanjali Tribute',
    gujTitle: 'ભાવભીની શ્રદ્ધાંજલિ',
    gradient: ['#1F2937', '#78350F'],
    accent: '#FDE68A',
    motif: 'garland_shradhanjali',
    basePrompt:
      'Respectful serene Indian Shradhanjali memorial poster backdrop, delicate white jasmine and golden marigold corner garlands, calm warm ivory-amber heavenly light rays and peaceful glowing candle aura, dignified frame border, clean center zone for portrait and tribute text, no random text.',
  },
];

export function buildDevotionalPrompt(
  presetId: PosterThemePresetId,
  fields: PosterEventFields,
  customAddons?: string
): string {
  const preset = DEVOTIONAL_AI_PROMPTS.find((p) => p.id === presetId) ?? DEVOTIONAL_AI_PROMPTS[0];
  const extras = [
    fields.programTitle ? `Theme spirit: ${fields.programTitle}` : '',
    fields.venue ? `Venue mood: ${fields.venue}` : '',
    fields.dateTheme ? `Date styling: ${fields.dateTheme}` : '',
    fields.locationTheme ? `Location vibe: ${fields.locationTheme}` : '',
    customAddons?.trim() || '',
  ]
    .filter(Boolean)
    .join('. ');

  return extras ? `${preset.basePrompt} ${extras}` : preset.basePrompt;
}

/**
 * Generates an instant free in-house high-res devotional vector/SVG background artwork,
 * OR uses the user's configured ChatGPT / OpenAI Image API (`dall-e-3`) when requested.
 */
export async function generatePosterBackdropWithAi(params: {
  presetId: PosterThemePresetId;
  customPrompt?: string;
  fields: PosterEventFields;
  useOpenAiApi?: boolean;
}): Promise<{ imageUri: string; usedOpenAi: boolean; promptUsed: string }> {
  const preset = DEVOTIONAL_AI_PROMPTS.find((p) => p.id === params.presetId) ?? DEVOTIONAL_AI_PROMPTS[0];
  const promptUsed = params.customPrompt?.trim() || buildDevotionalPrompt(params.presetId, params.fields);

  if (params.useOpenAiApi) {
    const apiKey = await secureBackendCredentials.getOpenAiApiKey().catch(() => '');
    if (apiKey) {
      const resp = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'dall-e-3',
          prompt: promptUsed,
          n: 1,
          size: '1024x1024',
          response_format: 'b64_json',
        }),
      });
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(errData.error?.message || `OpenAI Image API HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        data?: { b64_json?: string; url?: string }[];
      };
      const b64 = data.data?.[0]?.b64_json;
      if (b64) {
        return {
          imageUri: `data:image/png;base64,${b64}`,
          usedOpenAi: true,
          promptUsed,
        };
      }
      if (data.data?.[0]?.url) {
        return {
          imageUri: data.data[0].url,
          usedOpenAi: true,
          promptUsed,
        };
      }
    }
  }

  // Instant zero-cost in-house devotional mandala & temple spotlight SVG backdrop
  const [c1, c2] = preset.gradient;
  const acc = preset.accent;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
      <radialGradient id="halo" cx="50%" cy="38%" r="48%">
        <stop offset="0%" stop-color="${acc}" stop-opacity="0.34"/>
        <stop offset="65%" stop-color="${acc}" stop-opacity="0.08"/>
        <stop offset="100%" stop-color="${c1}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1080" height="1350" fill="url(#bg)"/>
    <circle cx="540" cy="510" r="520" fill="url(#halo)"/>
    <circle cx="540" cy="510" r="390" fill="none" stroke="${acc}" stroke-opacity="0.22" stroke-width="4" stroke-dasharray="16,12"/>
    <circle cx="540" cy="510" r="310" fill="none" stroke="${acc}" stroke-opacity="0.18" stroke-width="2"/>
    <path d="M90 140 Q540 240 990 140" fill="none" stroke="${acc}" stroke-opacity="0.45" stroke-width="6"/>
    <path d="M90 155 Q540 255 990 155" fill="none" stroke="${acc}" stroke-opacity="0.25" stroke-width="3" stroke-dasharray="10,10"/>
    <rect x="34" y="34" width="1012" height="1282" rx="34" fill="none" stroke="${acc}" stroke-opacity="0.6" stroke-width="5"/>
    <rect x="52" y="52" width="976" height="1246" rx="26" fill="none" stroke="${acc}" stroke-opacity="0.28" stroke-width="2"/>
  </svg>`;

  return {
    imageUri: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    usedOpenAi: false,
    promptUsed,
  };
}

/**
 * Generates a full editable Canva-like layer stack for a devotional theme,
 * pre-filling Gujarati Tithi from Panchang + Calligraphy + Artist Cutout Glow + Venue/Date/Social layers.
 */
export function buildThemedPosterPreset(params: {
  presetId: PosterThemePresetId;
  fields: PosterEventFields;
  artistPhotoUri?: string;
  artistLogoUri?: string;
  aiBackdropUri?: string;
}): {
  gradient: [string, string];
  layers: PosterLayer[];
  updatedFields: PosterEventFields;
} {
  const preset = DEVOTIONAL_AI_PROMPTS.find((p) => p.id === params.presetId) ?? DEVOTIONAL_AI_PROMPTS[0];
  const today = new Date();
  const ymd =
    params.fields.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(params.fields.eventDate)
      ? params.fields.eventDate
      : `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const panchang = getGujaratiPanchangForYmd(ymd);

  const updatedFields: PosterEventFields = {
    ...params.fields,
    programTitle: params.fields.programTitle || preset.gujTitle,
    heading:
      params.fields.heading ||
      (params.presetId === 'shradhanjali' ? '|| ૐ શાંતિ ||' : '|| જય શ્રી રામાપીર || • || જય ગુરુદેવ ||'),
    subtitle:
      params.fields.subtitle ||
      (params.presetId === 'thirty_three_jyot'
        ? 'અખંડ જ્યોત પ્રાગટ્ય તથા સંતવાણી'
        : params.presetId === 'shradhanjali'
          ? 'પરમ કૃપાળુ પરમાત્મા દિવ્ય આત્માને શાંતિ આપે એ જ પ્રાર્થના'
          : 'ભજન • સંતવાણી • લોકડાયરો'),
    eventDate: ymd,
    gujaratiDate: params.fields.gujaratiDate || `${panchang.gujaratiMonth} ${panchang.pakshaGuj} ${panchang.tithiNameGuj}`,
    tithi: params.fields.tithi || panchang.fullGujaratiLabel,
    dayName: params.fields.dayName || panchang.vaarGuj,
    posterThemeName: preset.label,
  };

  const layers: PosterLayer[] = [];
  if (params.aiBackdropUri) {
    layers.push({
      id: generateUUID(),
      type: 'image',
      name: 'AI Devotional Backdrop',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      rotation: 0,
      opacity: 0.92,
      visible: true,
      zIndex: 0,
      imageUri: params.aiBackdropUri,
      cropMode: 'cover',
    });
  }

  layers.push(
    {
      id: generateUUID(),
      type: 'border',
      name: 'Royal Gold Border',
      x: 3.5,
      y: 3.5,
      width: 93,
      height: 93,
      rotation: 0,
      opacity: 0.92,
      visible: true,
      zIndex: 1,
      strokeColor: preset.accent,
      strokeWidth: 2,
    },
    {
      id: generateUUID(),
      type: 'motif',
      name: `Motif (${preset.motif})`,
      x: 38,
      y: 5,
      width: 24,
      height: 11,
      rotation: 0,
      opacity: 0.95,
      visible: true,
      zIndex: 2,
      motifId: preset.motif,
      color: preset.accent,
    },
    {
      id: generateUUID(),
      type: 'text',
      name: 'Heading',
      x: 8,
      y: 16,
      width: 84,
      height: 6,
      rotation: 0,
      opacity: 0.95,
      visible: true,
      zIndex: 3,
      text: updatedFields.heading,
      fontSize: 13,
      fontFamily: 'noto_sans_gujarati',
      color: '#FDE68A',
      align: 'center',
    },
    {
      id: generateUUID(),
      type: 'text',
      name: 'Main Title (Gujarati Calligraphy)',
      x: 6,
      y: 22,
      width: 88,
      height: 12,
      rotation: 0,
      opacity: 1,
      visible: true,
      zIndex: 4,
      text: updatedFields.programTitle,
      fontSize: 23,
      fontFamily: 'gujarati_calligraphy',
      color: preset.accent,
      align: 'center',
      textShadowColor: 'rgba(0,0,0,0.65)',
      textShadowRadius: 6,
    },
    {
      id: generateUUID(),
      type: 'text',
      name: 'Subtitle',
      x: 10,
      y: 33,
      width: 80,
      height: 6,
      rotation: 0,
      opacity: 0.95,
      visible: true,
      zIndex: 5,
      text: updatedFields.subtitle,
      fontSize: 13,
      fontFamily: 'noto_sans_gujarati',
      color: '#FFFFFF',
      align: 'center',
    }
  );

  if (params.artistPhotoUri) {
    layers.push({
      id: generateUUID(),
      type: 'image',
      name: 'Artist Portrait (Face Glow Cutout)',
      x: 29,
      y: 39,
      width: 42,
      height: 29,
      rotation: 0,
      opacity: 1,
      visible: true,
      zIndex: 6,
      imageUri: params.artistPhotoUri,
      cropMode: 'cutout_glow',
      faceGlowColor: preset.accent,
      faceGlowRadius: 18,
    });
  }

  layers.push(
    {
      id: generateUUID(),
      type: 'text',
      name: 'Artist Name (Calligraphy)',
      x: 8,
      y: params.artistPhotoUri ? 69 : 46,
      width: 84,
      height: 8,
      rotation: 0,
      opacity: 1,
      visible: true,
      zIndex: 7,
      text: updatedFields.artistName || 'Kirtidan / Artist Name',
      fontSize: 20,
      fontFamily: 'english_calligraphy',
      fontStyle: 'italic',
      color: '#FDE047',
      align: 'center',
      textShadowColor: 'rgba(0,0,0,0.75)',
      textShadowRadius: 5,
    },
    {
      id: generateUUID(),
      type: 'text',
      name: 'Date, Tithi & Venue Block',
      x: 7,
      y: params.artistPhotoUri ? 77 : 58,
      width: 86,
      height: 14,
      rotation: 0,
      opacity: 1,
      visible: true,
      zIndex: 8,
      text: [
        `📅 ${updatedFields.eventDate} (${updatedFields.dayName})`,
        `🪔 ${updatedFields.gujaratiDate}`,
        updatedFields.venue ? `📍 ${updatedFields.venue}${updatedFields.address ? `, ${updatedFields.address}` : ''}` : '',
        updatedFields.jyotPragatyaTime ? `જ્યોત પ્રાગટ્ય: ${updatedFields.jyotPragatyaTime}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      fontSize: 12,
      fontFamily: 'noto_sans_gujarati',
      color: '#FFFFFF',
      align: 'center',
    }
  );

  if (params.artistLogoUri) {
    layers.push({
      id: generateUUID(),
      type: 'image',
      name: 'Artist Own Logo',
      x: 78,
      y: 6,
      width: 15,
      height: 11,
      rotation: 0,
      opacity: 0.95,
      visible: true,
      zIndex: 9,
      imageUri: params.artistLogoUri,
      cropMode: 'contain',
      isLogoLayer: true,
    });
  }

  layers.push({
    id: generateUUID(),
    type: 'watermark',
    name: 'Social Media & Contact',
    x: 8,
    y: 91,
    width: 84,
    height: 6,
    rotation: 0,
    opacity: 0.85,
    visible: true,
    zIndex: 10,
    text:
      [updatedFields.socialHandle, updatedFields.contactNumber].filter(Boolean).join(' • ') ||
      'Sur Sangrah Poster Studio',
    fontSize: 11,
    fontFamily: 'system_bold',
    color: '#FDE68A',
    align: 'center',
  });

  return { gradient: preset.gradient, layers, updatedFields };
}
