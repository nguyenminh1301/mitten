const DAY_MS = 86_400_000;

function parts(iso: string, timeZone: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso))) out[p.type] = p.value;
  return out;
}

export function localDay(iso: string, timeZone: string): string {
  const p = parts(iso, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** "9:08 AM" in the given zone. */
export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
}

/** "Today", "Yesterday", "3 days ago", "Tomorrow", then "Mon, Dec 8". Days follow the given zone. */
export function relativeDay(iso: string, timeZone: string, now: Date): string {
  const a = Date.parse(`${localDay(iso, timeZone)}T00:00:00Z`);
  const b = Date.parse(`${localDay(now.toISOString(), timeZone)}T00:00:00Z`);
  const diff = Math.round((b - a) / DAY_MS);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  if (diff > 1 && diff <= 6) return `${diff} days ago`;
  return new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(iso));
}

export function formatTempF(n: number): string {
  return `${n.toFixed(1)} °F`;
}

export function formatDuration(seconds: number): string {
  return seconds < 60 ? `${Math.max(0, Math.round(seconds))} sec` : `${Math.round(seconds / 60)} min`;
}

/** Running call clock "2:14". */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function firstName(name: string): string {
  return name.split(' ')[0] ?? name;
}
