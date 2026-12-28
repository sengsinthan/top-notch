import { useEffect } from "react";
import { LockKeyIcon } from "../components/notch/icons";
import { appError, onLockKey, watchLockKeys } from "../services/windowService";
import { lockKeyText, useLockKeyStore } from "../stores/lockKeyStore";
import { useSystemStatusStore } from "../stores/systemStatusStore";
import { useUiStore } from "../stores/uiStore";
import type { NotchFeature } from "./types";

/** Caps Lock or Num Lock turned on or off. */
export const lockKeys: NotchFeature = {
  id: "lockKeys",
  useSetup() {
    const enabled = useUiStore((s) => s.settings.showLockKeys);
    useEffect(() => {
      watchLockKeys(enabled).catch((e) => appError("watch_lock_keys failed", e));
    }, [enabled]);
    useEffect(() => {
      const off = onLockKey(({ key, on }) => {
        if (useSystemStatusStore.getState().dndActive) return;
        if (useUiStore.getState().settings.showLockKeys) useLockKeyStore.getState().show(key, on);
      });
      return () => {
        off.then((f) => f());
      };
    }, []);
  },
  useHud() {
    const { visible, key, on } = useLockKeyStore();
    if (!visible) return null;
    const text = lockKeyText(key, on);
    return {
      key: `lock-${key}`,
      priority: 2,
      label: text,
      icon: <LockKeyIcon size={15} lockKey={key} on={on} className="shrink-0" />,
      bar: null,
      text,
      bright: on,
    };
  },
  row: {
    tab: "alerts",
    setting: "showLockKeys",
    label: "Caps Lock and Num Lock",
    hint: "When either is turned on or off",
    switchLabel: "Show Caps Lock and Num Lock",
  },
};
