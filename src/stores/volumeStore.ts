import { create } from "zustand";
import { getMediaBackend } from "../services/mediaService";

/** How long the volume display stays after the last scroll. */
export const HUD_MS = 1200;
/** Volume change per mouse-wheel notch (5 %). */
export const STEP = 0.05;

/** Reads, or with `level` sets, an app's volume (0–1); null when it has no audio. */
export type VolumeApi = (sessionId: string, level?: number) => Promise<number | null>;

/** Volume change for one wheel event: 5 % per notch, smooth for trackpads. */
export function wheelStep(deltaY: number, deltaMode: number): number {
  // deltaMode 0 = pixels (~100 per notch), 1 = lines (~3 per notch), 2 = pages.
  const notches = deltaMode === 1 ? deltaY / 3 : deltaMode === 2 ? deltaY : deltaY / 100;
  return Math.max(-2 * STEP, Math.min(2 * STEP, -notches * STEP));
}

const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;

export interface VolumeStore {
  /** The volume display is showing. */
  visible: boolean;
  /** Current (optimistic) level 0–1, null until read. */
  level: number | null;
  /** The app has no audio session we can control. */
  unavailable: boolean;
  /** Changes the session's volume by `delta` and shows the display. */
  nudge(sessionId: string, delta: number): void;
}

/**
 * Scrolling fires many events: the level updates on screen at once, while at
 * most one request is in flight and the last one always carries the latest
 * level. The real level is read again at the start of each scroll, so changes
 * made in the app itself or the Windows mixer are picked up.
 */
export function createVolumeStore(api: VolumeApi) {
  let session: string | null = null;
  let known = false; // level is a fresh read for `session`
  let reading = false;
  let pending = 0; // scroll that arrived before the first read
  let target = 0;
  let sent: number | null = null;
  let inFlight = false;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  return create<VolumeStore>((set, get) => {
    const flush = () => {
      const sid = session;
      if (inFlight || !known || sid === null || sent === target) return;
      inFlight = true;
      const level = target;
      api(sid, level)
        .then((v) => {
          if (sid !== session) return;
          sent = level;
          if (v === null) set({ unavailable: true });
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
          // Also when the player was switched meanwhile: its change waited for this one.
          flush();
        });
    };

    const read = (sid: string) => {
      reading = true;
      api(sid)
        .then((v) => {
          if (sid !== session) return;
          if (v === null) {
            pending = 0;
            set({ unavailable: true, level: null });
            return;
          }
          known = true;
          sent = v;
          target = clamp(v + pending);
          pending = 0;
          set({ level: target, unavailable: false });
          flush();
        })
        .catch(() => {
          if (sid === session) set({ unavailable: true });
        })
        .finally(() => {
          reading = false;
          // The player was switched meanwhile: its scroll waits for a read too.
          if (session !== null && sid !== session) read(session);
        });
    };

    return {
      visible: false,
      level: null,
      unavailable: false,
      nudge(sessionId, delta) {
        // A new scroll (or another app): start from a fresh read.
        if (!get().visible || sessionId !== session) {
          session = sessionId;
          known = false;
          pending = 0;
          sent = null;
          set({ level: null, unavailable: false });
        }
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => set({ visible: false }), HUD_MS);
        set({ visible: true });

        if (get().unavailable) return;
        if (!known) {
          pending += delta;
          if (!reading) read(sessionId);
          return;
        }
        target = clamp(target + delta);
        set({ level: target });
        flush();
      },
    };
  });
}

export const useVolumeStore = createVolumeStore(async (sessionId, level) =>
  (await getMediaBackend()).volume(sessionId, level),
);
