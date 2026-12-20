export type DndMode = "off" | "windows" | "scheduled";

/** "22:30" → minutes after midnight; null when it isn't a valid time. */
export function parseTime(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * Whether `now` falls in the quiet hours from `start` to `end` (end excluded).
 * Ranges past midnight (22:00–07:00) work; equal times mean no quiet hours.
 */
export function inQuietHours(start: string, end: string, now: Date): boolean {
  const s = parseTime(start);
  const e = parseTime(end);
  if (s === null || e === null || s === e) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  return s < e ? t >= s && t < e : t >= s || t < e;
}

/** Whether Do Not Disturb is on right now. `windowsDnd` is null when it can't be read. */
export function dndActive(mode: DndMode, start: string, end: string, windowsDnd: boolean | null, now: Date): boolean {
  if (mode === "windows") return windowsDnd === true;
  if (mode === "scheduled") return inQuietHours(start, end, now);
  return false;
}
