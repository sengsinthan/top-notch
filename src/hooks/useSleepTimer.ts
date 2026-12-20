import { useEffect, useState } from "react";
import { getMediaBackend } from "../services/mediaService";
import { appLog } from "../services/windowService";
import { FADE_MS, fadeLevel, sleepLabel, sleepRemaining, useSleepStore } from "../stores/sleepStore";
import { useMediaStore } from "../stores/mediaStore";

const TICK_MS = 250;
/** After pausing, wait this long before putting the volume back (so the player has stopped). */
const RESTORE_AFTER_MS = 700;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs the sleep timer: in its last seconds fades the player's own volume
 * out, then pauses and puts the volume back where it was. Cancelling during
 * the fade also puts it back. Mount once at the root.
 */
export function useSleepTimer(): void {
  const timer = useSleepStore((s) => s.timer);

  useEffect(() => {
    if (!timer) return;
    const sessionId = useMediaStore.getState().state.sessionId;
    let original: number | null | undefined; // undefined: not read yet; null: no volume to fade
    let done = false;
    let busy = false;

    const restore = async () => {
      if (original != null && sessionId) {
        const backend = await getMediaBackend();
        await backend.volume(sessionId, original).catch(() => null);
      }
    };

    const tick = async () => {
      if (busy || done) return;
      busy = true;
      try {
        const media = useMediaStore.getState();
        const left = sleepRemaining(timer, media.state, Date.now());
        if (left === null) return;
        const playing = media.state.status === "playing";
        if (left <= 0) {
          done = true;
          if (playing) await media.send({ type: media.state.controls.pause ? "pause" : "toggle" });
          await wait(RESTORE_AFTER_MS);
          await restore();
          appLog(`sleep timer: ${playing ? "paused" : "ended (nothing playing)"}`);
          useSleepStore.getState().set(null);
          return;
        }
        if (left < FADE_MS && playing && sessionId) {
          const backend = await getMediaBackend();
          if (original === undefined) original = await backend.volume(sessionId).catch(() => null);
          if (original != null) await backend.volume(sessionId, fadeLevel(original, left)).catch(() => null);
        }
      } finally {
        busy = false;
      }
    };

    const id = window.setInterval(tick, TICK_MS);
    void tick();
    return () => {
      window.clearInterval(id);
      // Cancelled (or changed) during the fade: put the volume back.
      if (!done) void restore();
    };
  }, [timer]);
}

/** The sleep timer's short label ("23m", "45s", "End of song"), updated every second; null when off. */
export function useSleepLabel(): string | null {
  const timer = useSleepStore((s) => s.timer);
  const state = useMediaStore((s) => s.state);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timer) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer]);
  if (!timer) return null;
  return sleepLabel(timer, sleepRemaining(timer, state, now));
}
