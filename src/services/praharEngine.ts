import { bhajanRepo } from '@/db/repositories/bhajanRepo';
import { musicRepo } from '@/db/repositories/musicRepo';
import { raagRepo } from '@/db/repositories/raagRepo';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import type { Bhajan, MusicTrack, Prahar, Raag } from '@/types/models';
import { formatClockRange } from '@/utils/format';

export interface PraharSnapshot {
  timezone: string;
  timeFormat: '12h' | '24h';
  formattedTime: string;
  formattedDate: string;
  currentMinutesOfDay: number;
  currentPrahar: Prahar | null;
  nextPrahar: Prahar | null;
  minutesRemaining: number;
  remainingFormatted: string;
  recommendedRaags: Raag[];
  nextRecommendedRaags: Raag[];
  relatedBhajans: Bhajan[];
  relatedTracks: MusicTrack[];
}

export function parseTime24ToMinutes(hhmm: string): number {
  const [hStr, mStr] = (hhmm || '00:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return ((h % 24) + 24) % 24 * 60 + Math.max(0, Math.min(59, m));
}

export interface PraharDetailMeta {
  periodType: 'day' | 'night';
  periodLabel: string;
  periodShortLabel: string;
  durationMinutes: number;
  durationLabel: string;
  formattedWindow: string;
}

export function getPraharDetailMeta(
  p: Pick<Prahar, 'indexNumber' | 'startTime24' | 'endTime24'>,
  timeFormat: '12h' | '24h' = '12h'
): PraharDetailMeta {
  const startMin = parseTime24ToMinutes(p.startTime24);
  let endMin = parseTime24ToMinutes(p.endTime24);
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  const durationMinutes = Math.max(0, endMin - startMin);
  const hrs = Math.floor(durationMinutes / 60);
  const mins = durationMinutes % 60;
  const durationLabel =
    hrs > 0 && mins > 0
      ? `${hrs} hr${hrs === 1 ? '' : 's'} ${mins} mins`
      : hrs > 0
        ? `${hrs} hr${hrs === 1 ? '' : 's'}`
        : `${mins} mins`;

  const startHour = Math.floor(startMin / 60);
  const isDay = startHour >= 6 && startHour < 18;
  const periodType: 'day' | 'night' = isDay ? 'day' : 'night';

  return {
    periodType,
    periodLabel: isDay ? 'Day Prahar (દિવસ પ્રહર • Sunrise – Sunset)' : 'Night Prahar (રાત્રિ પ્રહર • Sunset – Sunrise)',
    periodShortLabel: isDay ? 'Day Prahar (દિવસ)' : 'Night Prahar (રાત્રિ)',
    durationMinutes,
    durationLabel,
    formattedWindow: formatClockRange(p.startTime24, p.endTime24, timeFormat),
  };
}

export function getZonedClockParts(
  date: Date,
  timezone: string,
  timeFormat: '12h' | '24h' = '12h'
): {
  hours: number;
  minutes: number;
  seconds: number;
  formattedTime: string;
  formattedDate: string;
} {
  try {
    const timeFmt = new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: timeFormat !== '24h',
    });
    const dateFmt = new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? date.getHours()) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? date.getMinutes());
    const s = Number(parts.find((p) => p.type === 'second')?.value ?? date.getSeconds());

    return {
      hours: h,
      minutes: m,
      seconds: s,
      formattedTime: timeFmt.format(date),
      formattedDate: dateFmt.format(date),
    };
  } catch {
    return {
      hours: date.getHours(),
      minutes: date.getMinutes(),
      seconds: date.getSeconds(),
      formattedTime: date.toLocaleTimeString(),
      formattedDate: date.toLocaleDateString(),
    };
  }
}

export function isMinuteInWindow(minuteOfDay: number, startMin: number, endMin: number): boolean {
  if (startMin === endMin) return true;
  if (startMin < endMin) {
    return minuteOfDay >= startMin && minuteOfDay < endMin;
  }
  // Wraps past midnight (e.g. 21:00 -> 00:00 or 22:00 -> 02:00)
  return minuteOfDay >= startMin || minuteOfDay < endMin;
}

export function resolvePraharForMinute(
  prahars: Prahar[],
  minuteOfDay: number
): { current: Prahar | null; next: Prahar | null; minutesRemaining: number } {
  if (prahars.length === 0) {
    return { current: null, next: null, minutesRemaining: 0 };
  }
  const sorted = [...prahars].sort((a, b) => a.indexNumber - b.indexNumber);

  let currentIdx = sorted.findIndex((p) => {
    const start = parseTime24ToMinutes(p.startTime24);
    let end = parseTime24ToMinutes(p.endTime24);
    if (end === 0 && start > 0) end = 24 * 60;
    return isMinuteInWindow(minuteOfDay, start, end);
  });

  if (currentIdx === -1) {
    currentIdx = 0;
  }

  const current = sorted[currentIdx];
  const next = sorted[(currentIdx + 1) % sorted.length];

  let endMin = parseTime24ToMinutes(current.endTime24);
  const startMin = parseTime24ToMinutes(current.startTime24);
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  const adjustedNow = minuteOfDay < startMin ? minuteOfDay + 24 * 60 : minuteOfDay;
  const minutesRemaining = Math.max(0, endMin - adjustedNow);

  return { current, next, minutesRemaining };
}

export function formatRemainingMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export async function getCurrentPraharSnapshot(referenceDate: Date = new Date()): Promise<PraharSnapshot> {
  const settings = await settingsRepo.getSettings();
  const timezone = settings.timezone || 'Asia/Kolkata';
  const timeFormat: '12h' | '24h' = settings.timeFormat === '24h' ? '24h' : '12h';
  const clock = getZonedClockParts(referenceDate, timezone, timeFormat);
  const currentMinutesOfDay = clock.hours * 60 + clock.minutes;

  const [prahars, raags, allBhajans, allTracks] = await Promise.all([
    raagRepo.listPrahars(),
    raagRepo.listRaags(),
    bhajanRepo.list({ limit: 100 }),
    musicRepo.listTracks(),
  ]);

  const { current, next, minutesRemaining } = resolvePraharForMinute(prahars, currentMinutesOfDay);

  const recommendedRaags = current
    ? raags.filter((r) => r.praharId === current.id || r.praharName === current.name)
    : [];
  const nextRecommendedRaags = next
    ? raags.filter((r) => r.praharId === next.id || r.praharName === next.name)
    : [];

  const recRaagNames = new Set(recommendedRaags.map((r) => r.name.toLowerCase()));
  const relatedBhajans = allBhajans
    .filter(
      (b) =>
        (current && b.prahar === current.name) ||
        (b.raagName && recRaagNames.has(b.raagName.toLowerCase()))
    )
    .slice(0, 6);

  const relatedTracks = allTracks
    .filter((t) => t.raagName && recRaagNames.has(t.raagName.toLowerCase()))
    .slice(0, 6);

  return {
    timezone,
    timeFormat,
    formattedTime: clock.formattedTime,
    formattedDate: clock.formattedDate,
    currentMinutesOfDay,
    currentPrahar: current,
    nextPrahar: next,
    minutesRemaining,
    remainingFormatted: formatRemainingMinutes(minutesRemaining),
    recommendedRaags,
    nextRecommendedRaags,
    relatedBhajans,
    relatedTracks,
  };
}
