import { useEffect } from "react";
import { appError, getMicState, onMic, onPrivacy, watchPrivacy } from "../services/windowService";
import { micChanged, newlyStarted, usePrivacyStore } from "../stores/privacyStore";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";
import { autoPause } from "./useAutoPause";

/**
 * The microphone's mute and which apps use the microphone and camera: reads
 * the starting state and follows Windows' reports. Which apps is only watched
 * while Settings → Alerts → Microphone and camera or Settings → Behaviour →
 * Pause during calls is on. Pop-ups for changes made outside the notch follow
 * the first one and Do Not Disturb. Mount once at the root.
 */
export function usePrivacy(): void {
  const enabled = useUiStore((s) => s.settings.showMicCamera || s.settings.pauseDuringCalls);

  useEffect(() => {
    let current = true;
    watchPrivacy(enabled).then(
      (inUse) => current && usePrivacyStore.setState(inUse),
      (e) => appError("watch_privacy failed", e),
    );
    return () => {
      current = false;
    };
  }, [enabled]);

  useEffect(() => {
    getMicState().then(
      (mic) => usePrivacyStore.setState({ mic }),
      (e) => appError("mic_state failed", e),
    );
    const allowed = () => useUiStore.getState().settings.showMicCamera && !useSystemStatusStore.getState().dndActive;

    const offMic = onMic((mic) => {
      const alert = micChanged(mic);
      if (alert && allowed()) usePrivacyStore.getState().showMicAlert(alert);
    });
    const offPrivacy = onPrivacy((now) => {
      const store = usePrivacyStore.getState();
      const started = newlyStarted(store, now);
      usePrivacyStore.setState({ microphone: now.microphone, camera: now.camera });
      if (useUiStore.getState().settings.pauseDuringCalls) autoPause.micChanged(store.microphone, now.microphone);
      if (started && allowed()) store.showStarted(started.device, started.app);
    });
    return () => {
      offMic.then((f) => f());
      offPrivacy.then((f) => f());
    };
  }, []);
}
