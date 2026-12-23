import { useEffect, useState } from "react";
import { fetchLyrics } from "../services/lyricsService";
import { useLyricsStore } from "../stores/lyricsStore";
import { useMediaStore } from "../stores/mediaStore";
import { useUiStore } from "../stores/uiStore";
import type { TrackInfo } from "../types/media";
import { lineIndexAt, parseLrc, plainLines, type LyricLine } from "../utils/lyrics";
import { positionAt } from "../utils/timeline";

/** Wait this long after a track change, so skipping quickly doesn't look up every song, and the duration has arrived. */
const SETTLE_MS = 700;

export function lyricsKey(track: TrackInfo | null): string | null {
  if (!track?.title) return null;
  return `${track.title}\u0000${track.artist}\u0000${track.album}`;
}

/** Looks up lyrics whenever the track changes (while lyrics are on). Mount once at the root. */
export function useLyrics(): void {
  const enabled = useUiStore((s) => s.settings.lyrics);
  const track = useMediaStore((s) => s.state.track);
  const key = lyricsKey(track);

  useEffect(() => {
    const store = useLyricsStore.getState();
    if (!enabled || key === null || track === null) return store.set(null, "off");
    if (store.key === key && store.status !== "error") return;
    store.set(key, "loading");

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const durationMs = useMediaStore.getState().state.timeline?.durationMs ?? 0;
      try {
        const result = await fetchLyrics({ title: track.title, artist: track.artist, album: track.album, durationMs });
        if (cancelled) return;
        const lines = result?.synced ? parseLrc(result.synced) : [];
        const set = useLyricsStore.getState().set;
        if (lines.length > 0) set(key, "synced", lines);
        else if (result?.instrumental) set(key, "instrumental");
        else if (result?.plain) set(key, "unsynced", plainLines(result.plain));
        else set(key, "none");
      } catch (e) {
        if (cancelled) return;
        console.error("lyrics lookup failed", e); // Rust logs it
        useLyricsStore.getState().set(key, "error");
      }
    }, SETTLE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // `track` is read only alongside `key`, which covers its fields.
  }, [enabled, key]);
}

export interface LyricPosition {
  /** -1 before the first line. */
  index: number;
  current: string;
  next: string;
}

/**
 * The line being sung, updated exactly when the next one starts (one timer,
 * no polling). Re-syncs whenever the player reports a new position.
 */
export function useLyricLine(lines: LyricLine[] | null): LyricPosition {
  const timeline = useMediaStore((s) => s.state.timeline);
  const status = useMediaStore((s) => s.state.status);
  const rate = useMediaStore((s) => s.state.playbackRate);
  const [, setTick] = useState(0);

  const index = lines ? lineIndexAt(lines, positionAt(timeline, status, rate, Date.now())) : -1;

  useEffect(() => {
    if (!lines || status !== "playing" || !timeline) return;
    const upcoming = lines[index + 1];
    if (!upcoming) return;
    const pos = positionAt(timeline, status, rate, Date.now());
    const wait = (upcoming.timeMs - pos) / (rate > 0 ? rate : 1);
    const t = window.setTimeout(() => setTick((n) => n + 1), Math.max(16, wait + 10));
    return () => window.clearTimeout(t);
  }, [lines, index, timeline, status, rate]);

  return {
    index,
    current: (lines && index >= 0 && lines[index].text) || "",
    next: lines?.[index + 1]?.text ?? "",
  };
}
