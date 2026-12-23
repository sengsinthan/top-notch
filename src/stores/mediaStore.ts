import { create } from "zustand";
import { getMediaBackend } from "../services/mediaService";
import type { Artwork, MediaCommand, MediaSnapshot, MediaState } from "../types/media";
import { positionAt } from "../utils/timeline";

const EMPTY: MediaState = {
  available: true,
  error: null,
  sessionId: null,
  appName: null,
  pinned: false,
  track: null,
  artworkId: null,
  status: "closed",
  playbackRate: 1,
  controls: { play: false, pause: false, toggle: false, next: false, previous: false, seek: false, shuffle: false, repeat: false },
  shuffle: null,
  repeat: null,
  timeline: null,
  sessions: [],
  apps: [],
};

const ARTWORK_CACHE = 4;

/** How long a shuffle/repeat click stays on screen while the player catches up. */
export const HOLD_MS = 2000;

export interface HeldModes {
  shuffle?: { value: boolean; until: number };
  repeat?: { value: MediaState["repeat"]; until: number };
}

/**
 * Players often report the old shuffle/repeat once more right after a change,
 * which made the button flicker back. A clicked value is kept until the player
 * confirms it or HOLD_MS passes. Confirmed or expired holds are dropped from `held`.
 */
export function withHeldModes(state: MediaState, held: HeldModes, now: number): MediaState {
  let out = state;
  if (held.shuffle) {
    if (now >= held.shuffle.until || state.shuffle === held.shuffle.value) delete held.shuffle;
    else out = { ...out, shuffle: held.shuffle.value };
  }
  if (held.repeat) {
    if (now >= held.repeat.until || state.repeat === held.repeat.value) delete held.repeat;
    else out = { ...out, repeat: held.repeat.value };
  }
  return out;
}

const held: HeldModes = {};

interface MediaStore {
  /** False until the first snapshot from the backend arrives. */
  loaded: boolean;
  state: MediaState;
  /** Recent artworks, newest first; the event may arrive before the state that references it. */
  artworks: Artwork[];
  /** The last command failed or was rejected by the player. */
  commandError: string | null;
  applySnapshot(s: MediaSnapshot): void;
  applyState(s: MediaState): void;
  addArtwork(a: Artwork): void;
  send(c: MediaCommand): Promise<void>;
  selectSession(id: string | null): Promise<void>;
  /** Brings the player's own window to the front. */
  openPlayer(): Promise<void>;
}

export const useMediaStore = create<MediaStore>((set, get) => ({
  loaded: false,
  state: EMPTY,
  artworks: [],
  commandError: null,

  applySnapshot: (s) => {
    if (s.artwork) get().addArtwork(s.artwork);
    set({ loaded: true, state: withHeldModes(s.state, held, Date.now()) });
  },
  applyState: (state) => set({ loaded: true, state: withHeldModes(state, held, Date.now()) }),
  addArtwork: (a) =>
    set((st) => ({
      artworks: [a, ...st.artworks.filter((x) => x.id !== a.id)].slice(0, ARTWORK_CACHE),
    })),

  async send(command) {
    const prev = get().state;
    // Optimistic update so the UI responds instantly; the next native event confirms it.
    const now = Date.now();
    const pos = positionAt(prev.timeline, prev.status, prev.playbackRate, now);
    if (command.type === "toggle" || command.type === "play" || command.type === "pause") {
      const playing = command.type === "toggle" ? prev.status !== "playing" : command.type === "play";
      set({
        state: {
          ...prev,
          status: playing ? "playing" : "paused",
          timeline: prev.timeline && { ...prev.timeline, positionMs: pos, capturedAtMs: now },
        },
      });
    } else if (command.type === "shuffle") {
      held.shuffle = { value: command.on, until: now + HOLD_MS };
      set({ state: { ...prev, shuffle: command.on } });
    } else if (command.type === "repeat") {
      held.repeat = { value: command.mode, until: now + HOLD_MS };
      set({ state: { ...prev, repeat: command.mode } });
    } else if (command.type === "seek" && prev.timeline) {
      set({
        state: { ...prev, timeline: { ...prev.timeline, positionMs: command.positionMs, capturedAtMs: now } },
      });
    }
    const fail = (message: string) => {
      // The player said no: show what it really has.
      delete held.shuffle;
      delete held.repeat;
      showError(message);
    };
    try {
      const backend = await getMediaBackend();
      const accepted = await backend.command(command);
      if (accepted) set({ commandError: null });
      else {
        fail("The player didn't accept that action");
        get().applySnapshot(await backend.snapshot());
      }
    } catch (e) {
      fail(String(e));
      try {
        get().applySnapshot(await (await getMediaBackend()).snapshot());
      } catch {
        set({ state: prev });
      }
    }
  },

  async selectSession(id) {
    await (await getMediaBackend()).selectSession(id);
  },

  async openPlayer() {
    const opened = await (await getMediaBackend()).openPlayer().catch(() => false);
    if (!opened) showError("Couldn't open the player");
  },
}));

/** Says for a moment that something didn't work. */
function showError(message: string): void {
  useMediaStore.setState({ commandError: message });
  window.setTimeout(() => {
    if (useMediaStore.getState().commandError === message) useMediaStore.setState({ commandError: null });
  }, 3000);
}

/** Artwork data URL for the current track, if it has arrived. */
export function useCurrentArtwork(): string | null {
  return useMediaStore((s) => s.artworks.find((a) => a.id === s.state.artworkId)?.dataUrl ?? null);
}
