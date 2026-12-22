import { create } from "zustand";
import type { MediaState } from "../types/media";
import { positionAt } from "../utils/timeline";
import type { VolumeApi } from "./volumeStore";

/** The volume fades out over this long before the music pauses. */
export const FADE_MS = 8000;

export type SleepTimer =
  | { kind: "minutes"; minutes: number; endsAt: number }
  /** Pauses when this song ends (`trackKey` is the song it was set on). */
  | { kind: "track"; trackKey: string };

/** The choices, in click order; after the last one the timer is off. */
export const SLEEP_CHOICES: Array<number | "track"> = [15, 30, 60, "track"];

interface SleepStore {
  timer: SleepTimer | null;
  set(timer: SleepTimer | null): void;
}

export const useSleepStore = create<SleepStore>((set) => ({
  timer: null,
  set: (timer) => set({ timer }),
}));

/** Identity of the song playing (same as the track-change peek uses). */
export function songKey(s: MediaState): string | null {
  if (!s.sessionId || !s.track) return null;
  return `${s.sessionId}\u0000${s.track.title}\u0000${s.track.artist}`;
}

/** The timer after `current` when the button is clicked; null = off. */
export function nextSleepTimer(current: SleepTimer | null, state: MediaState, now: number): SleepTimer | null {
  const index = current === null ? -1 : current.kind === "track" ? SLEEP_CHOICES.indexOf("track") : SLEEP_CHOICES.indexOf(current.minutes);
  for (let i = index + 1; i < SLEEP_CHOICES.length; i++) {
    const choice = SLEEP_CHOICES[i];
    if (choice !== "track") return { kind: "minutes", minutes: choice, endsAt: now + choice * 60_000 };
    // "End of this song" needs a song with a known length.
    const key = songKey(state);
    if (key && state.timeline && state.timeline.durationMs > 0) return { kind: "track", trackKey: key };
  }
  return null;
}

/**
 * Time left before the music pauses, or null when it can't be told yet
 * (end-of-song timer while paused or without a timeline). 0 = pause now.
 */
export function sleepRemaining(timer: SleepTimer, state: MediaState, now: number): number | null {
  if (timer.kind === "minutes") return Math.max(0, timer.endsAt - now);
  // The song changed (it ended and the next one started): pause now.
  if (songKey(state) !== timer.trackKey) return 0;
  if (!state.timeline || state.timeline.durationMs <= 0 || state.status !== "playing") return null;
  const left = state.timeline.durationMs - positionAt(state.timeline, state.status, state.playbackRate, now);
  return Math.max(0, left / (state.playbackRate > 0 ? state.playbackRate : 1));
}

/** Volume during the fade: `original` down to 0 over the last FADE_MS. */
export function fadeLevel(original: number, remainingMs: number): number {
  if (remainingMs >= FADE_MS) return original;
  return Math.max(0, original * (remainingMs / FADE_MS));
}

/**
 * Fades a player's own volume out and puts it back where it was. Switching to
 * another player during the fade puts the first one back and fades the new one.
 * One step at a time, in order: a late step must not undo putting it back.
 */
export function createFader(volume: VolumeApi) {
  /** The player being faded, and its volume before; null when it has none to fade. */
  let faded: { sessionId: string; original: number | null } | null = null;
  let last: Promise<void> = Promise.resolve();
  const inOrder = (step: () => Promise<void>) => (last = last.then(step));

  const putBack = async () => {
    const f = faded;
    faded = null;
    if (f !== null && f.original !== null) await volume(f.sessionId, f.original).catch(() => null);
  };
  return {
    fade: (sessionId: string, remainingMs: number) =>
      inOrder(async () => {
        if (faded?.sessionId !== sessionId) {
          await putBack();
          faded = { sessionId, original: await volume(sessionId).catch(() => null) };
        }
        const { original } = faded;
        if (original !== null) await volume(sessionId, fadeLevel(original, remainingMs)).catch(() => null);
      }),
    restore: () => inOrder(putBack),
  };
}

/** Short time left for the pill and the button: "23m", "45s"; "song" for end of song. */
export function sleepLabel(timer: SleepTimer, remainingMs: number | null): string {
  if (timer.kind === "track" && (remainingMs === null || remainingMs > 60_000)) return "End of song";
  if (remainingMs === null) return "";
  return remainingMs >= 60_000 ? `${Math.ceil(remainingMs / 60_000)}m` : `${Math.ceil(remainingMs / 1000)}s`;
}
