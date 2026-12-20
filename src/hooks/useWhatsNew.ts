import { useEffect, useRef } from "react";
import { useUiStore } from "../stores/uiStore";
import { useUpdateStore } from "../stores/updateStore";
import { whatsNewVersion } from "../stores/whatsNew";

/** The version to announce after an update, or null. */
export function useWhatsNewVersion(): string | null {
  const current = useUpdateStore((s) => s.currentVersion);
  const lastSeen = useUiStore((s) => s.settings.lastSeenVersion);
  return whatsNewVersion(current, lastSeen);
}

/** Marks the running version's "What's new" as seen. */
export function markWhatsNewSeen(): void {
  const current = useUpdateStore.getState().currentVersion;
  if (current) useUiStore.getState().updateSettings({ lastSeenVersion: current });
}

/**
 * Mount once at the root. Reads the running version; on a fresh install it is
 * recorded as seen, so only updates are announced. Otherwise the announcement
 * counts as seen once Settings (where it shows) has been opened and closed.
 */
export function useWhatsNew(): void {
  const current = useUpdateStore((s) => s.currentVersion);
  const loadVersion = useUpdateStore((s) => s.loadVersion);
  const lastSeen = useUiStore((s) => s.settings.lastSeenVersion);
  const view = useUiStore((s) => s.view);
  const announcing = whatsNewVersion(current, lastSeen) !== null;
  const prevView = useRef(view);

  useEffect(() => {
    if (prevView.current === "settings" && view !== "settings" && announcing) markWhatsNewSeen();
    prevView.current = view;
  }, [view, announcing]);

  useEffect(() => loadVersion(), [loadVersion]);
  useEffect(() => {
    if (current && lastSeen === null && /^\d+\.\d+\.\d+$/.test(current)) markWhatsNewSeen();
  }, [current, lastSeen]);
}
