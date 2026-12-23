// DEV-ONLY mock used when the UI runs in a normal browser (`pnpm dev`).
// Never loaded inside the Tauri app.
import type { Artwork, MediaState } from "../types/media";
import type { MediaBackend } from "./mediaService";

const tracks = [
  { title: "Midnight Signals", artist: "Example Artist", album: "Mock Album", durationMs: 214_000, hue: 210 },
  { title: "A Considerably Longer Track Title That Needs To Scroll", artist: "Another Example", album: "Mock", durationMs: 187_000, hue: 20 },
];

function art(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,55%)"/><stop offset="1" stop-color="hsl(${hue + 50},70%,30%)"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const EMPTY_MOCK: MediaState = {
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

let index = 0;
let shuffle = false;
let repeat: "none" | "track" | "list" = "none";
let playing = true;
let position = 30_000;
let capturedAt = Date.now();
const stateListeners = new Set<(s: MediaState) => void>();
const artListeners = new Set<(a: Artwork) => void>();

function current(): number {
  return playing ? position + (Date.now() - capturedAt) : position;
}

function artwork(): Artwork {
  return { id: `mock-${index}`, dataUrl: art(tracks[index].hue) };
}

function state(): MediaState {
  const t = tracks[index];
  const apps = ["Mock Player", "Mock Browser"];
  if (ignored.includes("Mock Player")) {
    return { ...EMPTY_MOCK, apps };
  }
  return {
    apps,
    available: true,
    error: null,
    sessionId: "mock",
    appName: "Mock Player",
    pinned: false,
    track: { title: t.title, artist: t.artist, album: t.album },
    artworkId: `mock-${index}`,
    status: playing ? "playing" : "paused",
    playbackRate: 1,
    controls: { play: true, pause: true, toggle: true, next: true, previous: true, seek: true, shuffle: true, repeat: true },
    shuffle,
    repeat,
    timeline: { positionMs: Math.min(current(), t.durationMs), durationMs: t.durationMs, capturedAtMs: Date.now() },
    sessions: [{ id: "mock", appName: "Mock Player", isPlaying: playing }],
  };
}

function push(changedTrack = false) {
  if (changedTrack) artListeners.forEach((l) => l(artwork()));
  const s = state();
  stateListeners.forEach((l) => l(s));
}

function setPos(ms: number) {
  position = ms;
  capturedAt = Date.now();
}

let volume = 0.6;
let ignored: string[] = [];

export const mockBackend: MediaBackend = {
  snapshot: async () => ({ state: state(), artwork: artwork() }),
  async command(c) {
    switch (c.type) {
      case "toggle":
        setPos(current());
        playing = !playing;
        break;
      case "play":
      case "pause":
        setPos(current());
        playing = c.type === "play";
        break;
      case "next":
      case "previous":
        index = (index + (c.type === "next" ? 1 : tracks.length - 1)) % tracks.length;
        setPos(0);
        push(true);
        return true;
      case "seek":
        setPos(c.positionMs);
        break;
      case "shuffle":
        shuffle = c.on;
        break;
      case "repeat":
        repeat = c.mode;
        break;
    }
    push();
    return true;
  },
  selectSession: async () => {},
  async setIgnored(apps) {
    ignored = apps;
    push();
  },
  async volume(_sessionId, level) {
    if (level !== undefined) volume = level;
    return volume;
  },
  openPlayer: async () => false,
  // A fresh wrapper per registration, like Tauri's listen: the same callback
  // registered twice (React's dev double mount) must not share one Set entry.
  async onState(cb) {
    const l = (s: MediaState) => cb(s);
    stateListeners.add(l);
    return () => stateListeners.delete(l);
  },
  async onArtwork(cb) {
    const l = (a: Artwork) => cb(a);
    artListeners.add(l);
    return () => artListeners.delete(l);
  },
};
