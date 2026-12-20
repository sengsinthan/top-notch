import { useEffect } from "react";
import { onAudioLevel, setAudioMeter } from "../services/audioLevelService";
import { useAudioLevelStore } from "../stores/audioLevelStore";

/**
 * Measures the player's loudness for the waveform while `sessionId` is given
 * (music playing and the notch visible); the native side sleeps otherwise.
 * Mount once at the root.
 */
export function useAudioMeter(sessionId: string | null): void {
  useEffect(() => {
    const off = onAudioLevel((level) => useAudioLevelStore.getState().setLevel(level));
    return () => {
      off.then((f) => f());
    };
  }, []);

  useEffect(() => {
    void setAudioMeter(sessionId).catch((e) => console.error("set_audio_meter failed", e));
    if (sessionId === null) useAudioLevelStore.getState().setLevel(null);
  }, [sessionId]);
}
