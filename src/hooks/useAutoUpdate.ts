import { useEffect } from "react";
import { useUiStore } from "../stores/uiStore";
import { useUpdateStore } from "../stores/updateStore";

/** First check, shortly after launch (so startup isn't slowed). */
export const FIRST_CHECK_MS = 15_000;
/** How often to see whether a check is due. */
const POLL_MS = 60 * 60 * 1000;
/** Checks are at least this far apart. */
export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;

export function isCheckDue(lastChecked: number | null, now: number): boolean {
  return lastChecked === null || now - lastChecked >= CHECK_EVERY_MS;
}

/**
 * With "Check for updates automatically" on, quietly looks for a new release
 * soon after launch and then about once a day. Mount once at the root.
 */
export function useAutoUpdate(): void {
  const enabled = useUiStore((s) => s.settings.checkForUpdates);

  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      const { lastChecked, check } = useUpdateStore.getState();
      if (isCheckDue(lastChecked, Date.now())) void check(false);
    };
    const first = window.setTimeout(run, FIRST_CHECK_MS);
    const poll = window.setInterval(run, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(poll);
    };
  }, [enabled]);
}
