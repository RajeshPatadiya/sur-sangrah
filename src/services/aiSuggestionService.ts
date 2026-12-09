import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { eventRepo } from '@/db/repositories/eventRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import type { Bhajan, EventBooking, MusicTrack, Prahar, Raag } from '@/types/models';
import { formatClockRange } from '@/utils/format';
import { getGujaratiPanchangForYmd, type GujaratiPanchangDay } from './gujaratiPanchang';
import { getCurrentPraharSnapshot } from './praharEngine';
import { secureBackendCredentials } from './storageBackends/secureBackendCredentials';

export type AiContextModule =
  | 'home'
  | 'bhajan_library'
  | 'performance'
  | 'music'
  | 'events'
  | 'raags';

export interface AiModuleSuggestionReport {
  module: AiContextModule;
  prahar: Prahar | null;
  panchang: GujaratiPanchangDay;
  headline: string;
  rationale: string;
  recommendedBhajans: { item: Bhajan; score: number; reason: string }[];
  recommendedTracks: { item: MusicTrack; score: number; reason: string }[];
  recommendedRaags: Raag[];
  aiNote: string | null;
}

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function getContextualAiSuggestions(options: {
  module: AiContextModule;
  scaleSurFilter?: string;
  raagFilter?: string;
  eventFocus?: EventBooking | null;
  askOpenAi?: boolean;
}): Promise<AiModuleSuggestionReport> {
  const { module, scaleSurFilter, raagFilter, eventFocus, askOpenAi } = options;

  const [snap, allBhajans, allTracks, allRaags, upEvents] = await Promise.all([
    getCurrentPraharSnapshot(),
    bhajanRepo.list({ limit: 250 }),
    musicRepo.listTracks(),
    raagRepo.listRaags(),
    eventRepo.list({ status: 'upcoming' }),
  ]);

  const currentPrahar = snap.currentPrahar;
  const panchang = getGujaratiPanchangForYmd(eventFocus?.eventDate || todayYmd());
  const recRaagNames = new Set(snap.recommendedRaags.map((r) => r.name.toLowerCase()));
  const nextRaagNames = new Set(snap.nextRecommendedRaags.map((r) => r.name.toLowerCase()));
  const targetEvent = eventFocus ?? upEvents[0] ?? null;

  const scoredBhajans = allBhajans
    .map((b) => {
      let score = 20;
      const reasons: string[] = [];

      if (currentPrahar && b.prahar === currentPrahar.name) {
        score += 35;
        reasons.push(`Matches ${currentPrahar.timeOfDayLabel}`);
      }
      if (b.raagName && recRaagNames.has(b.raagName.toLowerCase())) {
        score += 28;
        reasons.push(`Raag ${b.raagName}`);
      } else if (b.raagName && nextRaagNames.has(b.raagName.toLowerCase())) {
        score += 12;
        reasons.push(`Next Prahar: ${b.raagName}`);
      }
      if (scaleSurFilter && b.scaleSur.toLowerCase().includes(scaleSurFilter.toLowerCase())) {
        score += 22;
        reasons.push(`Scale ${b.scaleSur}`);
      }
      if (raagFilter && b.raagName.toLowerCase().includes(raagFilter.toLowerCase())) {
        score += 25;
        reasons.push(`Target Raag ${b.raagName}`);
      }
      if (targetEvent?.category && `${b.entryType} ${b.tags.join(' ')}`.toLowerCase().includes(targetEvent.category.toLowerCase().split(' ')[0])) {
        score += 18;
        reasons.push(`Fits ${targetEvent.category} event`);
      }
      if (panchang.festivals.some((f) => f.includes('રામાપીર')) && b.title.includes('રામાપીર')) {
        score += 25;
        reasons.push('Special Ramapir Beej Pick');
      }
      if (b.isFavorite) {
        score += 8;
        reasons.push('Favorite');
      }

      return {
        item: b,
        score,
        reason: reasons.length > 0 ? reasons.join(' • ') : `${b.entryType.toUpperCase()} repertoire`,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  const scoredTracks = allTracks
    .map((t) => {
      let score = 15;
      const reasons: string[] = [];
      if (t.raagName && recRaagNames.has(t.raagName.toLowerCase())) {
        score += 34;
        reasons.push(`Current Prahar Raag ${t.raagName}`);
      }
      if (scaleSurFilter && t.scaleSur.toLowerCase().includes(scaleSurFilter.toLowerCase())) {
        score += 26;
        reasons.push(`Scale ${t.scaleSur}`);
      }
      if (targetEvent?.scaleSur && t.scaleSur.toLowerCase().includes(targetEvent.scaleSur.toLowerCase())) {
        score += 20;
        reasons.push(`Stage key ${targetEvent.scaleSur}`);
      }
      if (t.isFavorite) {
        score += 8;
      }
      return {
        item: t,
        score,
        reason: reasons.length > 0 ? reasons.join(' • ') : `${t.category} track`,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const praharLabel = currentPrahar
    ? `${currentPrahar.gujaratiName} (${formatClockRange(currentPrahar.startTime24, currentPrahar.endTime24, snap.timeFormat)})`
    : 'Any Time';

  const moduleHeadlines: Record<AiContextModule, string> = {
    home: `AI Picks for ${praharLabel}`,
    bhajan_library: `AI Stage & Devotional Picks • ${praharLabel}`,
    performance: `AI Setlist Curator for ${targetEvent?.title || 'Live Program'}`,
    music: `AI Backing & Listening Tracks • ${praharLabel}`,
    events: `AI Stage Prep for ${targetEvent?.title || panchang.gujaratiMonth}`,
    raags: `AI Raag & Riyaz Focus • ${praharLabel}`,
  };

  let aiNote: string | null = null;
  if (askOpenAi) {
    const key = await secureBackendCredentials.getOpenAiApiKey().catch(() => '');
    if (key) {
      try {
        const prompt = `Suggest a concise 3-line Gujarati+English musical flow for Indian devotional/Santvani music during Prahar "${praharLabel}", Gujarati Panchang "${panchang.fullEnglishLabel}", top Raags: ${snap.recommendedRaags
          .slice(0, 5)
          .map((r) => r.name)
          .join(', ')}.`;
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            max_tokens: 180,
          }),
        });
        if (resp.ok) {
          const json = (await resp.json()) as {
            choices?: { message?: { content?: string } }[];
          };
          aiNote = json.choices?.[0]?.message?.content?.trim() || null;
        }
      } catch {
        aiNote = null;
      }
    }
  }

  return {
    module,
    prahar: currentPrahar,
    panchang,
    headline: moduleHeadlines[module],
    rationale: `${panchang.fullGujaratiLabel} • Recommended Raags: ${
      snap.recommendedRaags
        .slice(0, 4)
        .map((r) => r.name)
        .join(', ') || allRaags[0]?.name || 'Yaman'
    }`,
    recommendedBhajans: scoredBhajans,
    recommendedTracks: scoredTracks,
    recommendedRaags: snap.recommendedRaags.slice(0, 12),
    aiNote,
  };
}
