import { useEffect } from "react";
import { getMicState, getPrivacyStatus, onMic, onPrivacy } from "../services/windowService";
import { micChanged, newlyStarted, usePrivacyStore } from "../stores/privacyStore";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";

/**
 * The microphone's mute and which apps use the microphone and camera: reads
 * the starting state and follows Windows' reports. Pop-ups for changes made
 * outside the notch follow Settings → Alerts → Microphone and camera and Do
 * Not Disturb. Mount once at the root.
 */
export function usePrivacy(): void {
  useEffect(() => {
    getMicState().then(
      (mic) => usePrivacyStore.setState({ mic }),
      (e) => console.error("mic_state failed", e),
    );
    getPrivacyStatus().then(
      (inUse) => usePrivacyStore.setState(inUse),
      (e) => console.error("privacy_status failed", e),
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
      if (started && allowed()) store.showStarted(started.device, started.app);
    });
    return () => {
      offMic.then((f) => f());
      offPrivacy.then((f) => f());
    };
  }, []);
}
