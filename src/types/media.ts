// Mirrors src-tauri/src/media/models.rs (serde camelCase).

export type PlaybackStatus = "closed" | "opened" | "changing" | "stopped" | "playing" | "paused";

export type RepeatMode = "none" | "track" | "list";

export interface TrackInfo {
  title: string;
  artist: string;
  album: string;
}

export interface ControlSupport {
  play: boolean;
  pause: boolean;
  toggle: boolean;
  next: boolean;
  previous: boolean;
  seek: boolean;
  shuffle: boolean;
  repeat: boolean;
}

/** Position observed at `capturedAtMs` (Unix ms); extrapolate while playing. */
export interface Timeline {
  positionMs: number;
  durationMs: number;
  capturedAtMs: number;
}

export interface SessionSummary {
  id: string;
  appName: string;
  isPlaying: boolean;
}

export interface MediaState {
  available: boolean;
  error: string | null;
  sessionId: string | null;
  appName: string | null;
  pinned: boolean;
  track: TrackInfo | null;
  artworkId: string | null;
  status: PlaybackStatus;
  playbackRate: number;
  controls: ControlSupport;
  /** null when the player doesn't report it. */
  shuffle: boolean | null;
  repeat: RepeatMode | null;
  timeline: Timeline | null;
  sessions: SessionSummary[];
  /** Every app with an open media session, ignored ones included. */
  apps: string[];
}

export interface Artwork {
  id: string;
  dataUrl: string;
}

export interface MediaSnapshot {
  state: MediaState;
  artwork: Artwork | null;
}

export type MediaCommand =
  | { type: "play" }
  | { type: "pause" }
  | { type: "toggle" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "seek"; positionMs: number }
  | { type: "shuffle"; on: boolean }
  | { type: "repeat"; mode: RepeatMode };
