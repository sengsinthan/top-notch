import { CameraIcon, MicIcon } from "../components/notch/icons";
import { usePrivacy } from "../hooks/usePrivacy";
import { micAlertText, startedText, usePrivacyStore } from "../stores/privacyStore";
import type { NotchFeature } from "./types";

/** The microphone muted or unmuted, and apps starting to use the microphone or camera. */
export const micCamera: NotchFeature = {
  id: "micCamera",
  useSetup: usePrivacy,
  useHud() {
    const micAlert = usePrivacyStore((s) => s.micAlert);
    const started = usePrivacyStore((s) => s.started);
    if (micAlert) {
      const text = micAlertText(micAlert);
      return {
        key: `mic-${micAlert}`,
        priority: 5, // usually the answer to the mute shortcut just pressed
        label: text,
        icon: <MicIcon size={15} off={micAlert !== "unmuted"} className={`shrink-0 ${micAlert === "muted" ? "mic-muted" : "text-notch-fg/85"}`} />,
        bar: null,
        text,
        bright: micAlert !== "noMic",
      };
    }
    if (started) {
      const text = startedText(started);
      return {
        key: `started-${started.device}-${started.app}`,
        priority: 3,
        label: text,
        icon:
          started.device === "camera" ? (
            <CameraIcon size={15} className="camera-in-use shrink-0" />
          ) : (
            <MicIcon size={15} className="mic-in-use shrink-0" />
          ),
        bar: null,
        text,
        bright: true,
      };
    }
    return null;
  },
  row: {
    tab: "alerts",
    setting: "showMicCamera",
    label: "Microphone and camera",
    hint: "A dot while apps use them, a red mic when muted",
    switchLabel: "Show microphone and camera use",
  },
};
