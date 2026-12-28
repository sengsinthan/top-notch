// Types for Top Notch plugins (plugin API 1). For editor help: put this file next
// to your main.js and start it with   /// <reference path="./top-notch.d.ts" />

/** What's playing. Needs "media.read". */
interface TopNotchMedia {
  title: string;
  artist: string;
  album: string;
  /** The player's name, e.g. "Spotify". */
  player: string;
  playing: boolean;
}

/** Needs "battery.read". The level is read about once a minute. */
interface TopNotchBattery {
  /** 0–100 */
  percent: number;
  charging: boolean;
}

interface TopNotchPopup {
  /** Up to 40 characters; with `bar`, up to 5 (such as "75%"). */
  text: string;
  /** 0–1: shows a level, with the text beside it. */
  bar?: number;
  tone?: "warn" | "danger";
  /** 1–6; 2 when left out. */
  seconds?: number;
}

type TopNotchSettings = Readonly<Record<string, boolean | number | string>>;

declare const topNotch: {
  readonly apiVersion: 1;
  /** The user's choices for the settings in plugin.json. */
  readonly settings: TopNotchSettings;
  /** What `save` kept last time; null the first time. */
  readonly saved: any;

  /** Calls back now with what is known, and at every change. Returns a function that ends it. */
  on(event: "media", callback: (media: TopNotchMedia | null) => void): () => void;
  on(event: "battery", callback: (battery: TopNotchBattery | null) => void): () => void;
  /** The user changed the settings. */
  on(event: "settings", callback: (settings: TopNotchSettings) => void): () => void;
  /** The user clicked the plugin's button. */
  on(event: "button", callback: () => void): () => void;

  /** Needs "media.control". */
  media(command: "toggle" | "next" | "previous"): void;
  /** Shows a short message. Needs "popup". Not shown during Do Not Disturb. */
  popup(popup: string | TopNotchPopup): void;
  /** The small icon in the collapsed notch, with up to 8 characters beside it; null hides it. Needs the place "icon". */
  icon(icon: { text?: string | number; label?: string } | null): void;
  /** The button's tooltip, and whether it looks switched on. Needs the place "button". */
  button(button: { label?: string; on?: boolean }): void;
  /** Keeps one value (anything JSON can hold, up to 64 KB) for next time, as `saved`. */
  save(value: unknown): void;
  /** Writes to the plugin's log, in the plugin window. */
  log(...values: unknown[]): void;
};
