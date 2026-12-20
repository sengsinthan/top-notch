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
};

const ARTWORK_CACHE = 4;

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
}

export const useMediaStore = create<MediaStore>((set, get) => ({
  loaded: false,
  state: EMPTY,
  artworks: [],
  commandError: null,

  applySnapshot: (s) => {
    if (s.artwork) get().addArtwork(s.artwork);
    set({ loaded: true, state: s.state });
  },
  applyState: (state) => set({ loaded: true, state }),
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
      set({ state: { ...prev, shuffle: command.on } });
    } else if (command.type === "repeat") {
      set({ state: { ...prev, repeat: command.mode } });
    } else if (command.type === "seek" && prev.timeline) {
      set({
        state: { ...prev, timeline: { ...prev.timeline, positionMs: command.positionMs, capturedAtMs: now } },
      });
    }
    const fail = (message: string) => {
      set({ commandError: message });
      window.setTimeout(() => {
        if (get().commandError === message) set({ commandError: null });
      }, 3000);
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
}));

/** Artwork data URL for the current track, if it has arrived. */
export function useCurrentArtwork(): string | null {
  return useMediaStore((s) => s.artworks.find((a) => a.id === s.state.artworkId)?.dataUrl ?? null);
}
