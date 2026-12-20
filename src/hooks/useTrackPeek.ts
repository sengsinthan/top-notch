import { useEffect, useRef } from "react";
import { useMediaStore } from "../stores/mediaStore";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";
import type { MediaState } from "../types/media";

const PEEK_MS = 3500;
const PEEK_AFTER_HOVER_MS = 1500;

/** Identity of what is playing; null when nothing is. */
export function trackKey(s: MediaState): string | null {
  if (!s.sessionId || !s.track) return null;
  return `${s.sessionId}\u0000${s.track.title}\u0000${s.track.artist}`;
}

/**
 * Switches to the `peek` view when the track changes while the notch is
 * collapsed (including when music starts). Ignores the state that is already
 * playing at startup. Returns the unsubscribe function.
 */
export function watchTrackChanges(): () => void {
  let prev: string | null | undefined; // undefined until the first loaded state
  return useMediaStore.subscribe((m) => {
    if (!m.loaded) return;
    const key = trackKey(m.state);
    if (prev === undefined || key === prev) {
      prev = key;
      return;
    }
    prev = key;
    const ui = useUiStore.getState();
    const dnd = useSystemStatusStore.getState().dndActive;
    if (key && ui.settings.peekOnTrackChange && !dnd && !ui.fullscreen && ui.view === "compact") {
      ui.setView("peek");
    }
  });
}

/** Track-change peek, returning to compact after a few seconds (hover keeps it open). */
export function useTrackPeek(): void {
  useEffect(() => watchTrackChanges(), []);

  const view = useUiStore((s) => s.view);
  const hovered = useUiStore((s) => s.hovered);
  const wasHovered = useRef(false);

  useEffect(() => {
    if (view !== "peek") {
      wasHovered.current = false;
      return;
    }
    if (hovered) {
      wasHovered.current = true;
      return;
    }
    const t = window.setTimeout(
      () => {
        const ui = useUiStore.getState();
        if (ui.view === "peek") ui.setView("compact");
      },
      wasHovered.current ? PEEK_AFTER_HOVER_MS : PEEK_MS,
    );
    return () => window.clearTimeout(t);
  }, [view, hovered]);
}
