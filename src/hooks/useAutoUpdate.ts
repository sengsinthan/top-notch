import { useEffect } from "react";
import { useUiStore } from "../stores/uiStore";
import { useUpdateStore } from "../stores/updateStore";

/** First check, shortly after launch (so startup isn't slowed). */
export const FIRST_CHECK_MS = 15_000;
/** How often to see whether a check is due (just a clock comparison). */
const POLL_MS = 5 * 60 * 1000;
/** Successful checks are this far apart. */
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
/** After a failed check (e.g. offline), try again this soon. */
export const RETRY_MS = 5 * 60 * 1000;

export function isCheckDue(
  s: { lastChecked: number | null; lastAttempt: number | null; lastFailed: boolean },
  now: number,
): boolean {
  if (s.lastFailed && s.lastAttempt !== null) return now - s.lastAttempt >= RETRY_MS;
  return s.lastChecked === null || now - s.lastChecked >= CHECK_EVERY_MS;
}

/**
 * With "Check for updates automatically" on, quietly looks for a new release
 * soon after launch, then every 6 hours; a failed check is retried after
 * 5 minutes. Mount once at the root.
 */
export function useAutoUpdate(): void {
  const enabled = useUiStore((s) => s.settings.checkForUpdates);

  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      const s = useUpdateStore.getState();
      if (s.status !== "available" && isCheckDue(s, Date.now())) void s.check(false);
    };
    const first = window.setTimeout(run, FIRST_CHECK_MS);
    const poll = window.setInterval(run, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(poll);
    };
  }, [enabled]);
}
