import { create } from "zustand";
import { appError, setMicMute, type InUse, type MicState } from "../services/windowService";
import { HUD_MS } from "./volumeStore";

export type Device = "microphone" | "camera";
/** What the microphone pop-up says. */
export type MicAlert = "muted" | "unmuted" | "noMic";

export interface PrivacyStore {
  /** Apps using each device now, by name. */
  microphone: string[];
  camera: string[];
  /** The default microphone; null until it has been read. */
  mic: MicState | null;
  /** The microphone pop-up showing, if any. */
  micAlert: MicAlert | null;
  /** The "… is using the camera" pop-up showing, if any. */
  started: { device: Device; app: string } | null;
  showMicAlert(alert: MicAlert): void;
  showStarted(device: Device, app: string): void;
  /** The mute shortcut: mutes or unmutes every microphone, and says so. */
  toggleMic(): void;
}

let micTimer: ReturnType<typeof setTimeout> | undefined;
let startedTimer: ReturnType<typeof setTimeout> | undefined;
/** Mute changes sent and not yet answered: Windows' own reports of them are ignored meanwhile. */
let pending = 0;

export const usePrivacyStore = create<PrivacyStore>((set, get) => ({
  microphone: [],
  camera: [],
  mic: null,
  micAlert: null,
  started: null,
  showMicAlert(micAlert) {
    clearTimeout(micTimer);
    micTimer = setTimeout(() => set({ micAlert: null }), HUD_MS);
    set({ micAlert });
  },
  showStarted(device, app) {
    clearTimeout(startedTimer);
    startedTimer = setTimeout(() => set({ started: null }), HUD_MS * 2);
    set({ started: { device, app } });
  },
  toggleMic() {
    const { mic } = get();
    if (!mic?.present) return get().showMicAlert("noMic");
    const muted = !mic.muted;
    // Shown at once; Windows' answer follows.
    set({ mic: { ...mic, muted } });
    get().showMicAlert(muted ? "muted" : "unmuted");
    pending++;
    setMicMute(muted).then(
      (now) => {
        pending--;
        if (pending === 0) set({ mic: now });
      },
      (e) => {
        pending--;
        appError(`microphone ${muted ? "mute" : "unmute"} failed`, e);
        if (pending === 0) set({ mic });
      },
    );
  },
}));

/**
 * Windows reported the microphone (muted from anywhere: the shortcut, a mic
 * key, Settings; or a microphone plugged in or removed). Returns the pop-up to
 * show for a change made elsewhere, if any; the shortcut shows its own.
 */
export function micChanged(now: MicState): MicAlert | null {
  if (pending > 0) return null;
  const prev = usePrivacyStore.getState().mic;
  usePrivacyStore.setState({ mic: now });
  if (!prev?.present || !now.present || prev.muted === now.muted) return null;
  return now.muted ? "muted" : "unmuted";
}

/** The first app that has just started using a device (the camera first), if any. */
export function newlyStarted(prev: InUse, now: InUse): { device: Device; app: string } | null {
  const camera = now.camera.find((a) => !prev.camera.includes(a));
  if (camera) return { device: "camera", app: camera };
  const mic = now.microphone.find((a) => !prev.microphone.includes(a));
  if (mic) return { device: "microphone", app: mic };
  return null;
}

export interface Indicator {
  /** Green for the camera (with or without the microphone), orange for the microphone. */
  dot: Device | null;
  /** A red crossed-out microphone: an app is listening, but the microphone is muted. */
  muted: boolean;
  /** Says who is using what, for the tooltip and screen readers. */
  label: string;
}

/**
 * What the pill shows. The muted microphone only shows while an app is using
 * the microphone: muted while nobody listens is nothing to be reminded of.
 */
export function indicator(inUse: InUse, mic: MicState | null, enabled: boolean): Indicator {
  if (!enabled) return { dot: null, muted: false, label: "" };
  const listening = inUse.microphone.length > 0;
  const muted = listening && mic?.present === true && mic.muted;
  const dot: Device | null = inUse.camera.length > 0 ? "camera" : listening && !muted ? "microphone" : null;
  const parts: string[] = [];
  if (listening) parts.push(`Microphone${muted ? " (muted)" : ""}: ${inUse.microphone.join(", ")}`);
  if (inUse.camera.length > 0) parts.push(`Camera: ${inUse.camera.join(", ")}`);
  return { dot, muted, label: parts.join(" · ") };
}

export function micAlertText(alert: MicAlert): string {
  return alert === "muted" ? "Microphone muted" : alert === "unmuted" ? "Microphone on" : "No microphone";
}

export function startedText({ device, app }: { device: Device; app: string }): string {
  return `${app} is using the ${device}`;
}
