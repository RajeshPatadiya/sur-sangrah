export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

export function safeJsonParse<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback;
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFC')
    .toLowerCase()
    .trim();
}

export function formatClockTime(
  hhmm: string | null | undefined,
  mode: '12h' | '24h' = '12h'
): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hRaw, mRaw] = hhmm.trim().split(':');
  const hNum = Number(hRaw);
  const mNum = Number(mRaw);
  if (Number.isNaN(hNum) || Number.isNaN(mNum)) return hhmm;
  const h = ((hNum % 24) + 24) % 24;
  const m = Math.max(0, Math.min(59, mNum));
  if (mode === '24h') {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatClockRange(
  start24: string | null | undefined,
  end24: string | null | undefined,
  mode: '12h' | '24h' = '12h'
): string {
  const s = formatClockTime(start24, mode);
  const e = formatClockTime(end24, mode);
  if (s && e) return `${s}–${e}`;
  return s || e || '';
}
