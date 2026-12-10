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

export type AiPosterEngineId = 'inhouse' | 'chatgpt' | 'gemini' | 'custom_endpoint' | 'canva';

export type PosterMoodId =
  | 'saffron_royale'
  | 'midnight_gold'
  | 'temple_crimson'
  | 'serene_ivory'
  | 'emerald_peacock';

export const AI_ENGINE_OPTIONS: {
  id: AiPosterEngineId;
  label: string;
  badge: string;
  description: string;
}[] = [
  {
    id: 'inhouse',
    label: 'In-House Devotional Studio',
    badge: 'Free / Offline',
    description: 'Instant vector mandala, temple spotlight & Gujarati Panchang composition with zero API cost.',
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT / OpenAI Image (DALL·E 3)',
    badge: 'OpenAI Key',
    description: 'Generates photorealistic temple/stage art & Gujarati poster headlines via OpenAI API.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini Studio',
    badge: 'Gemini Key',
    description: 'Uses Gemini 2.0 Flash image generation & Gujarati devotional copywriting via Google AI Studio.',
  },
  {
    id: 'custom_endpoint',
    label: 'Custom Poster AI Endpoint',
    badge: 'Self-Hosted',
    description: 'Calls EXPO_PUBLIC_POSTER_AI_ENDPOINT webhook for Flux, SDXL, or your private backend.',
  },
  {
    id: 'canva',
    label: 'Canva Design Brief Export',
    badge: 'External App',
    description: 'Copies tailored AI prompt + event fields and launches Canva for hybrid finishing.',
  },
];

export const POSTER_MOOD_OPTIONS: {
  id: PosterMoodId;
  label: string;
  gradient: [string, string];
  accent: string;
}[] = [
  { id: 'saffron_royale', label: 'Saffron Royale', gradient: ['#1E1B4B', '#9A3412'], accent: '#FCD34D' },
  { id: 'midnight_gold', label: 'Midnight Concert Gold', gradient: ['#0F172A', '#312E81'], accent: '#FBBF24' },
  { id: 'temple_crimson', label: 'Temple Crimson Jyot', gradient: ['#450A0A', '#B45309'], accent: '#FDE047' },
  { id: 'serene_ivory', label: 'Serene Tribute Amber', gradient: ['#1F2937', '#78350F'], accent: '#FDE68A' },
  { id: 'emerald_peacock', label: 'Mayur Emerald Lotus', gradient: ['#064E3B', '#1E3A8A'], accent: '#FCD34D' },
];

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
 * OR calls OpenAI (DALL-E 3), Google Gemini Studio, or a configured Custom AI Endpoint.
 */
export async function generatePosterBackdropWithAi(params: {
  presetId: PosterThemePresetId;
  customPrompt?: string;
  fields: PosterEventFields;
  useOpenAiApi?: boolean;
  engine?: AiPosterEngineId;
  moodId?: PosterMoodId;
}): Promise<{
  imageUri: string;
  usedOpenAi: boolean;
  engineUsed: AiPosterEngineId;
  promptUsed: string;
  gradient: [string, string];
  accent: string;
}> {
  const preset = DEVOTIONAL_AI_PROMPTS.find((p) => p.id === params.presetId) ?? DEVOTIONAL_AI_PROMPTS[0];
  const mood = POSTER_MOOD_OPTIONS.find((m) => m.id === params.moodId);
  const gradient = mood ? mood.gradient : preset.gradient;
  const accent = mood ? mood.accent : preset.accent;
  const resolvedEngine: AiPosterEngineId = params.engine || (params.useOpenAiApi ? 'chatgpt' : 'inhouse');
  const moodHint = mood ? `Color atmosphere: ${mood.label} (${gradient[0]} to ${gradient[1]} with ${accent} gold).` : '';
  const baseText = params.customPrompt?.trim() || buildDevotionalPrompt(params.presetId, params.fields);
  const promptUsed = moodHint ? `${baseText} ${moodHint}` : baseText;

  if (resolvedEngine === 'chatgpt') {
    const apiKey = await secureBackendCredentials.getOpenAiApiKey().catch(() => '');
    if (!apiKey) {
      throw new Error('OpenAI API key is empty. Save your OpenAI key in the AI Studio modal or pick In-House / Gemini.');
    }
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
        engineUsed: 'chatgpt',
        promptUsed,
        gradient,
        accent,
      };
    }
    if (data.data?.[0]?.url) {
      return {
        imageUri: data.data[0].url,
        usedOpenAi: true,
        engineUsed: 'chatgpt',
        promptUsed,
        gradient,
        accent,
      };
    }
  }

  if (resolvedEngine === 'gemini') {
    const geminiKey = await secureBackendCredentials.getGeminiApiKey().catch(() => '');
    if (!geminiKey) {
      throw new Error('Gemini API key is empty. Save your Google AI Studio key inside the AI modal first.');
    }
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptUsed }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      }),
    });
    if (!resp.ok) {
      const errData = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(errData.error?.message || `Gemini Image API HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as {
      candidates?: {
        content?: {
          parts?: {
            inlineData?: { mimeType?: string; data?: string };
          }[];
        };
      }[];
    };
    const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      throw new Error('Gemini returned no image data for this prompt.');
    }
    return {
      imageUri: `data:${inline.mimeType || 'image/png'};base64,${inline.data}`,
      usedOpenAi: false,
      engineUsed: 'gemini',
      promptUsed,
      gradient,
      accent,
    };
  }

  if (resolvedEngine === 'custom_endpoint') {
    const customUrl = process.env.EXPO_PUBLIC_POSTER_AI_ENDPOINT;
    if (!customUrl) {
      throw new Error('EXPO_PUBLIC_POSTER_AI_ENDPOINT is not configured in environment variables.');
    }
    const resp = await fetch(customUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: promptUsed, presetId: params.presetId, moodId: params.moodId }),
    });
    if (!resp.ok) {
      throw new Error(`Custom AI endpoint HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as { imageUrl?: string; b64_json?: string };
    const uri = data.b64_json ? `data:image/png;base64,${data.b64_json}` : data.imageUrl;
    if (!uri) {
      throw new Error('Custom AI endpoint returned neither imageUrl nor b64_json.');
    }
    return {
      imageUri: uri,
      usedOpenAi: false,
      engineUsed: 'custom_endpoint',
      promptUsed,
      gradient,
      accent,
    };
  }

  // Instant zero-cost in-house devotional mandala & temple spotlight SVG backdrop
  const [c1, c2] = gradient;
  const acc = accent;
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
    <circle cx="540" cy="510" r="390" fill="none" stroke="${acc}" stroke-opacity="0.24" stroke-width="4" stroke-dasharray="16,12"/>
    <circle cx="540" cy="510" r="310" fill="none" stroke="${acc}" stroke-opacity="0.2" stroke-width="2"/>
    <path d="M90 140 Q540 240 990 140" fill="none" stroke="${acc}" stroke-opacity="0.48" stroke-width="6"/>
    <path d="M90 155 Q540 255 990 155" fill="none" stroke="${acc}" stroke-opacity="0.28" stroke-width="3" stroke-dasharray="10,10"/>
    <rect x="34" y="34" width="1012" height="1282" rx="34" fill="none" stroke="${acc}" stroke-opacity="0.62" stroke-width="5"/>
    <rect x="52" y="52" width="976" height="1246" rx="26" fill="none" stroke="${acc}" stroke-opacity="0.3" stroke-width="2"/>
  </svg>`;

  return {
    imageUri: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    usedOpenAi: false,
    engineUsed: 'inhouse',
    promptUsed,
    gradient,
    accent,
  };
}

export interface AiGeneratedPosterCopy {
  heading: string;
  programTitle: string;
  subtitle: string;
  socialCaption: string;
  engineUsed: AiPosterEngineId;
}

/**
 * Generates devotional Gujarati headings, program titles, subtitles, and social share captions
 * using ChatGPT, Gemini, or smart offline Santvani copy templates so existing posters can be upgraded live.
 */
export async function generateAiGujaratiPosterCopy(params: {
  presetId: PosterThemePresetId;
  fields: PosterEventFields;
  customPrompt?: string;
  engine: AiPosterEngineId;
}): Promise<AiGeneratedPosterCopy> {
  const preset = DEVOTIONAL_AI_PROMPTS.find((p) => p.id === params.presetId) ?? DEVOTIONAL_AI_PROMPTS[0];
  const instruction = `Return compact JSON with keys heading, programTitle, subtitle, socialCaption in Gujarati script (respectful devotional Indian event poster copy). Theme: ${preset.label}. Artist: ${params.fields.artistName || 'Kirtidan / Artist'}. Venue: ${params.fields.venue || 'Gujarat'}. Extra context: ${params.customPrompt || params.fields.programTitle || ''}.`;

  if (params.engine === 'chatgpt') {
    const apiKey = await secureBackendCredentials.getOpenAiApiKey().catch(() => '');
    if (apiKey) {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'You are an expert Gujarati devotional event poster designer and copywriter.' },
            { role: 'user', content: instruction },
          ],
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { choices?: { message?: { content?: string } }[] };
        const raw = data.choices?.[0]?.message?.content;
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AiGeneratedPosterCopy>;
          if (parsed.programTitle) {
            return {
              heading: parsed.heading || '|| જય ગુરુદેવ ||',
              programTitle: parsed.programTitle,
              subtitle: parsed.subtitle || 'ભજન • સંતવાણી • લોકડાયરો',
              socialCaption: parsed.socialCaption || `${parsed.programTitle} — આપ સૌને હાર્દિક આમંત્રણ!`,
              engineUsed: 'chatgpt',
            };
          }
        }
      }
    }
  }

  if (params.engine === 'gemini') {
    const geminiKey = await secureBackendCredentials.getGeminiApiKey().catch(() => '');
    if (geminiKey) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: instruction }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AiGeneratedPosterCopy>;
          if (parsed.programTitle) {
            return {
              heading: parsed.heading || '|| જય ગુરુદેવ ||',
              programTitle: parsed.programTitle,
              subtitle: parsed.subtitle || 'ભજન • સંતવાણી • લોકડાયરો',
              socialCaption: parsed.socialCaption || `${parsed.programTitle} — આપ સૌને હાર્દિક આમંત્રણ!`,
              engineUsed: 'gemini',
            };
          }
        }
      }
    }
  }

  // Offline high-craft devotional Gujarati copywriter
  const templates: Record<PosterThemePresetId, Omit<AiGeneratedPosterCopy, 'engineUsed'>> = {
    ramapir_santvani: {
      heading: '|| અલખ ધણીની જય || • || જય શ્રી રામાપીર ||',
      programTitle: 'શ્રી રામાપીર ભવ્ય સંતવાણી મહોત્સવ',
      subtitle: 'નેજા પાઠ • જ્યોત પ્રાગટ્ય • અલૌકિક ભજન સંગીત',
      socialCaption: `આપ સૌ ધર્મપ્રેમી જનતાને શ્રી રામાપીર સંતવાણી મહોત્સવમાં હાર્દિક નિમંત્રણ 🙏 (${params.fields.venue || 'શુભ સ્થળ'})`,
    },
    thirty_three_jyot: {
      heading: '|| ૐ નમો નારાયણ || • || જય સદગુરુ ||',
      programTitle: 'શ્રી ૩૩ જ્યોત પાઠ તથા દિવ્ય સંતવાણી',
      subtitle: 'અખંડ જ્યોત દર્શન • સંત સમાગમ • મહાપ્રસાદ',
      socialCaption: `શ્રી ૩૩ જ્યોત પાઠની પાવન સંધ્યાએ આપ સૌ પધારવા ભાવભીનું આમંત્રણ 🪔`,
    },
    bhajan_sandhya: {
      heading: '|| શ્રી ગણેશાય નમઃ ||',
      programTitle: 'ભવ્ય ભક્તિ સંગીત – ભજન સંધ્યા',
      subtitle: 'શાસ્ત્રીય રાગ આધારિત ભજન, સાખી તથા ગઝલ',
      socialCaption: `સુર સંગ્રાહ પ્રસ્તુત ભજન સંધ્યામાં સંગીતમય ભક્તિનો લ્હાવો લો 🎶`,
    },
    diwa_jyot: {
      heading: '|| શુભમ ભવતુ ||',
      programTitle: 'દિવા અને અખંડ જ્યોત ઉત્સવ',
      subtitle: 'દીપ પ્રાગટ્ય • રાસ ગરબા • સંતવાણી',
      socialCaption: `દિવા અને જ્યોતના પાવન પ્રકાશમાં ભજન સંધ્યાનું હાર્દિક આમંત્રણ ✨`,
    },
    shradhanjali: {
      heading: '|| ૐ શાંતિ || • || સદ્ગતિ પ્રાર્થના ||',
      programTitle: 'પરમ ભાવભીની શ્રદ્ધાંજલિ તથા ભજન સ્મરણ',
      subtitle: 'પરમ કૃપાળુ પરમાત્મા દિવ્ય આત્માને ચિર શાંતિ અર્પે એ જ પ્રાર્થના',
      socialCaption: `દિવંગત આત્માને પ્રભુ ચરણોમાં શ્રદ્ધાંજલિ અર્પણ 🙏`,
    },
  };

  return { ...templates[params.presetId], engineUsed: 'inhouse' };
}

/**
 * Enhances an EXISTING poster layer stack without destroying custom artist photos, logos, or widgets:
 * - Swaps or inserts 'AI Devotional Backdrop' at layer 0 if `backdropUri` is provided
 * - Updates Heading / Program Title / Subtitle text layers if `copy` is provided
 * - Harmonizes border & motif accents with chosen mood/preset if `harmonizeColors` is true
 */
export function applyAiEnhancementToExistingLayers(
  existingLayers: PosterLayer[],
  options: {
    presetId: PosterThemePresetId;
    moodId?: PosterMoodId;
    backdropUri?: string;
    copy?: AiGeneratedPosterCopy;
    harmonizeColors?: boolean;
  }
): { layers: PosterLayer[]; gradient: [string, string]; accent: string } {
  const preset = DEVOTIONAL_AI_PROMPTS.find((p) => p.id === options.presetId) ?? DEVOTIONAL_AI_PROMPTS[0];
  const mood = POSTER_MOOD_OPTIONS.find((m) => m.id === options.moodId);
  const gradient = mood ? mood.gradient : preset.gradient;
  const accent = mood ? mood.accent : preset.accent;

  let next = existingLayers.map((l) => ({ ...l }));

  if (options.harmonizeColors !== false) {
    next = next.map((l) => {
      if (l.type === 'border') return { ...l, strokeColor: accent };
      if (l.type === 'motif') return { ...l, color: accent };
      if (l.type === 'image' && l.cropMode === 'cutout_glow') {
        return { ...l, faceGlowColor: accent, faceGlowRadius: l.faceGlowRadius ?? 18 };
      }
      return l;
    });
  }

  if (options.copy) {
    next = next.map((l) => {
      if (l.type !== 'text') return l;
      const lowerName = l.name.toLowerCase();
      if (lowerName.includes('heading')) return { ...l, text: options.copy!.heading, color: accent };
      if (lowerName.includes('main title') || lowerName.includes('program title') || lowerName.includes('headline')) {
        return { ...l, text: options.copy!.programTitle, color: accent };
      }
      if (lowerName.includes('subtitle')) return { ...l, text: options.copy!.subtitle };
      return l;
    });
  }

  if (options.backdropUri) {
    const existingBgIdx = next.findIndex(
      (l) => l.type === 'image' && (l.name === 'AI Devotional Backdrop' || (l.zIndex === 0 && !l.isLogoLayer))
    );
    if (existingBgIdx >= 0) {
      next[existingBgIdx] = {
        ...next[existingBgIdx],
        name: 'AI Devotional Backdrop',
        imageUri: options.backdropUri,
        visible: true,
        cropMode: 'cover',
      };
    } else {
      next = [
        {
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
          imageUri: options.backdropUri,
          cropMode: 'cover',
        },
        ...next.map((l, idx) => ({ ...l, zIndex: Math.max(1, l.zIndex || idx + 1) })),
      ];
    }
  }

  return { layers: next, gradient, accent };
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
