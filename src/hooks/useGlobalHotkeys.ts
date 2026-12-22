import { useEffect } from "react";
import {
  appError,
  focusNotch,
  onHotkey,
  onLockKey,
  onSystemVolume,
  setHotkeys,
  watchLockKeys,
  type HotkeyAction,
} from "../services/windowService";
import { useLockKeyStore } from "../stores/lockKeyStore";
import { useMediaStore } from "../stores/mediaStore";
import { usePrivacyStore } from "../stores/privacyStore";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useSystemVolumeStore } from "../stores/systemVolumeStore";
import { useUiStore } from "../stores/uiStore";
import { STEP, useVolumeStore } from "../stores/volumeStore";

/** Carries out a system-wide shortcut, the same way the notch's own controls do. */
export function runHotkey(action: HotkeyAction, focus: () => void = () => void focusNotch()): void {
  const media = useMediaStore.getState();
  const { sessionId, controls } = media.state;
  const hasMedia = media.loaded && sessionId !== null;
  const ui = useUiStore.getState();

  switch (action) {
    case "toggle":
    case "next":
    case "previous":
      if (hasMedia && controls[action]) void media.send({ type: action });
      break;
    case "volumeUp":
    case "volumeDown":
      if (hasMedia && ui.view !== "settings") {
        useVolumeStore.getState().nudge(sessionId, action === "volumeUp" ? STEP : -STEP);
      }
      break;
    case "notch":
      if (ui.view === "compact" || ui.view === "peek") {
        ui.setView("expanded");
        focus();
      } else {
        ui.setView("compact");
      }
      break;
    case "micMute":
      usePrivacyStore.getState().toggleMic();
      break;
  }
}

/**
 * Registers the system-wide shortcuts while the setting is on, and listens for
 * them and for system volume and lock key changes. Mount once at the root.
 */
export function useGlobalHotkeys(): void {
  // Paused while a new shortcut is being recorded, so pressing it doesn't run it.
  const enabled = useUiStore((s) => s.settings.globalHotkeys && !s.recordingShortcut);
  const bindings = useUiStore((s) => s.settings.shortcuts);
  const setUnavailable = useUiStore((s) => s.setHotkeysInUse);
  const lockKeys = useUiStore((s) => s.settings.showLockKeys);

  useEffect(() => {
    let current = true;
    setHotkeys(enabled, bindings).then(
      (inUse) => current && setUnavailable(inUse),
      (e) => appError("set_hotkeys failed", e),
    );
    return () => {
      current = false;
    };
  }, [enabled, bindings, setUnavailable]);

  useEffect(() => {
    watchLockKeys(lockKeys).catch((e) => appError("watch_lock_keys failed", e));
  }, [lockKeys]);

  useEffect(() => {
    const off = onHotkey((action) => runHotkey(action));
    const off2 = onSystemVolume(({ level, muted }) => {
      // Do Not Disturb silences the pop-ups (not the notch's own controls).
      if (useSystemStatusStore.getState().dndActive) return;
      if (useUiStore.getState().settings.showSystemVolume) useSystemVolumeStore.getState().show(level, muted);
    });
    const off3 = onLockKey(({ key, on }) => {
      if (useSystemStatusStore.getState().dndActive) return;
      if (useUiStore.getState().settings.showLockKeys) useLockKeyStore.getState().show(key, on);
    });
    return () => {
      off.then((f) => f());
      off2.then((f) => f());
      off3.then((f) => f());
    };
  }, []);
}
