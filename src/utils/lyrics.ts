export interface LyricLine {
  timeMs: number;
  /** Empty for an instrumental break. */
  text: string;
}

const STAMP = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const OFFSET = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

/**
 * Parses LRC: `[mm:ss.xx] text`, several stamps on one line, `[offset:+/-ms]`.
 * Metadata tags ([ar:], [ti:]…) and unstamped lines are ignored. Sorted by time.
 */
export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  let offset = 0;
  for (const raw of lrc.split(/\r?\n/)) {
    const line = raw.trim();
    const off = OFFSET.exec(line);
    if (off) {
      offset = Number(off[1]);
      continue;
    }
    const times: number[] = [];
    let rest = line;
    // Stamps lead the line; collect them all, then the rest is the text.
    let m: RegExpExecArray | null;
    while ((m = STAMP.exec(rest))) {
      const frac = m[3] ?? "0";
      const ms = Number(frac.padEnd(3, "0").slice(0, 3));
      times.push(Number(m[1]) * 60_000 + Number(m[2]) * 1000 + ms);
      rest = rest.slice(m[0].length);
    }
    const text = rest.trim();
    for (const t of times) lines.push({ timeMs: t, text });
  }
  // A positive offset means the lyrics should appear sooner.
  return lines
    .map((l) => ({ ...l, timeMs: Math.max(0, l.timeMs - offset) }))
    .sort((a, b) => a.timeMs - b.timeMs);
}

/** Lyrics without times, a line each (empty between verses). */
export function plainLines(text: string): LyricLine[] {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => ({ timeMs: 0, text: line.trim() }));
}

/** Index of the line being sung at `positionMs`, or -1 before the first. */
export function lineIndexAt(lines: LyricLine[], positionMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= positionMs) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}
