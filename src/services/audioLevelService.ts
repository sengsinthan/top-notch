import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

const inTauri = isTauri();

/** Follow a media session's loudness (its AUMID), or stop with null. */
export async function setAudioMeter(sessionId: string | null): Promise<void> {
  if (inTauri) return invoke("set_audio_meter", { sessionId });
  mockMeter(sessionId !== null);
}

/**
 * The followed player's loudness when it changes (read 10 times a second, in
 * 5% steps); null when its audio can't be found. Nothing while the notch is hidden.
 */
export async function onAudioLevel(cb: (level: number | null) => void): Promise<UnlistenFn> {
  if (inTauri) return listen<number | null>("media://level", (e) => cb(e.payload));
  mockListeners.add(cb);
  return () => mockListeners.delete(cb);
}

// DEV-ONLY, in a plain browser (`pnpm dev`): add `?mockLevel` to the URL for a
// fake beat, so the waveform's real-audio mode can be seen without Tauri.
const mockListeners = new Set<(level: number | null) => void>();
let mockTimer: number | undefined;
function mockMeter(on: boolean) {
  window.clearInterval(mockTimer);
  mockTimer = undefined;
  if (!on || !new URLSearchParams(location.search).has("mockLevel")) return;
  const start = performance.now();
  mockTimer = window.setInterval(() => {
    const t = (performance.now() - start) / 1000;
    const beat = Math.exp(-((t * 2) % 1) * 5); // 120 bpm kick
    const level = Math.min(1, 0.35 + 0.5 * beat + 0.1 * Math.sin(t * 7.3));
    mockListeners.forEach((l) => l(Math.round(level * 100) / 100));
  }, 100);
}
