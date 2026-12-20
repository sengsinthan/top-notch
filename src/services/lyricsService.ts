import { invoke, isTauri } from "@tauri-apps/api/core";

/** Mirrors src-tauri/src/lyrics.rs. */
export interface LyricsResult {
  /** LRC text with timestamps. */
  synced: string | null;
  plain: string | null;
  instrumental: boolean;
}

export interface LyricsQuery {
  title: string;
  artist: string;
  album: string;
  /** 0 when unknown. */
  durationMs: number;
}

/** Looks the track up on LRCLIB (through Rust); null when there are none. */
export function fetchLyrics(q: LyricsQuery): Promise<LyricsResult | null> {
  if (!isTauri() && import.meta.env.DEV) return mockLyrics(q);
  return invoke<LyricsResult | null>("fetch_lyrics", { ...q, durationMs: Math.round(q.durationMs) });
}

/** DEV-ONLY (`pnpm dev` in a browser): a line every 4 s with a break in the middle. */
async function mockLyrics(q: LyricsQuery): Promise<LyricsResult | null> {
  await new Promise((r) => setTimeout(r, 400));
  if (q.title.startsWith("A Considerably")) return null;
  const words = ["Lights across the water", "Signals in the dark", "Every line a little louder", "", "Hold on to the spark", "Midnight keeps on calling", "And I follow every word"];
  const synced = Array.from({ length: 60 }, (_, i) => {
    const s = i * 4;
    const stamp = `[${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}.00]`;
    return `${stamp} ${words[i % words.length]}`;
  }).join("\n");
  return { synced, plain: null, instrumental: false };
}
