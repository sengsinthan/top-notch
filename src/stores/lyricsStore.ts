import { create } from "zustand";
import type { LyricLine } from "../utils/lyrics";

export type LyricsStatus = "off" | "loading" | "synced" | "unsynced" | "instrumental" | "none" | "error";

interface LyricsStore {
  /** Which track these are for (see lyricsKey). */
  key: string | null;
  status: LyricsStatus;
  /** Empty unless status is "synced" or "unsynced"; the times count only when it's "synced". */
  lines: LyricLine[];
  set(key: string | null, status: LyricsStatus, lines?: LyricLine[]): void;
}

export const useLyricsStore = create<LyricsStore>((set) => ({
  key: null,
  status: "off",
  lines: [],
  set: (key, status, lines = []) => set({ key, status, lines }),
}));

/** The timed lines, or null when the track has no synced lyrics. */
export function useSyncedLines(): LyricLine[] | null {
  return useLyricsStore((s) => (s.status === "synced" ? s.lines : null));
}
