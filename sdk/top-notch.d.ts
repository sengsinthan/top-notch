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

interface TopNotchControl {
  /** What `on("control")` gets. */
  id: string;
  /** One of these, or a `text`. */
  icon?: "play" | "pause" | "stop" | "next" | "previous";
  /** Up to 4 characters, such as "+5". */
  text?: string | number;
  /** The tooltip, up to 60 characters. */
  label?: string;
}

/** What the plugin's widget shows. Whatever is left out isn't shown. */
interface TopNotchWidget {
  /** Up to 40 characters; the plugin's name when left out. */
  title?: string;
  /** Up to 60 characters, below the title. */
  text?: string;
  /** 0–1: a bar. */
  progress?: number;
  /**
   * Shows the time left before `text`, and the bar. In milliseconds: when it ends (as `Date.now()`), and how
   * long it takes in all (up to a day). Top Notch counts by itself; at 0 it's up to the plugin to show something else.
   */
  countdown?: { end: number; total: number };
  /** Up to 3. With 1 or 3, the middle one is the main one: larger, and still there while another widget is open. */
  controls?: TopNotchControl[];
  /** In the middle of something: the notch opens with this widget open while no music plays. */
  active?: boolean;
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
  /** The user clicked one of the widget's controls. */
  on(event: "control", callback: (id: string) => void): () => void;
  /** Whether the plugin's widget is on screen. For work that is only worth doing while someone can see it. */
  on(event: "visible", callback: (visible: boolean) => void): () => void;
  /** The plugin's own program wrote a line of JSON: this is its value. */
  on(event: "program", callback: (message: any) => void): () => void;

  /** Needs "media.control". */
  media(command: "toggle" | "next" | "previous"): void;
  /** Shows a short message. Needs "popup". Not shown during Do Not Disturb. */
  popup(popup: string | TopNotchPopup): void;
  /** The small icon in the collapsed notch, with up to 8 characters beside it; null hides it. Needs the place "icon". */
  icon(icon: { text?: string | number; label?: string } | null): void;
  /** The button's tooltip, and whether it looks switched on. Needs the place "button". */
  button(button: { label?: string; on?: boolean }): void;
  /** The plugin's widget in the open notch. Needs the place "widget". */
  widget(widget: TopNotchWidget): void;
  /** Keeps one value (anything JSON can hold, up to 64 KB) for next time, as `saved`. */
  save(value: unknown): void;
  /** Sends a value (anything JSON can hold) to the plugin's own program, as one line on its stdin. Needs `program` in plugin.json. */
  program(message: unknown): void;
  /** Writes to the plugin's log, in the Customise window. */
  log(...values: unknown[]): void;
};
