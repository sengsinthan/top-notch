import { useEffect, useMemo, useRef, useState } from "react";
import { sendArrangement, type Arrangements } from "../services/arrangeService";
import { appError } from "../services/windowService";
import { cleanArrangement } from "../utils/arrangement";
import { cleanTheme, type Theme } from "../utils/theme";

// For the Customise window. The settings belong to the notch's own window (uiStore): here they are
// only read, as last saved, and a change is sent there. Two windows saving them would undo each other's.

const KEY = "top-notch.settings";

function savedSettings(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}")?.state?.settings ?? {};
  } catch {
    return {};
  }
}

const themeOf = () => cleanTheme(savedSettings().theme);

export function useSavedTheme(): Theme {
  const [theme, setTheme] = useState(themeOf);
  useEffect(() => {
    const update = () => setTheme(themeOf());
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);
  return theme;
}

export function readArrangements(settings: Record<string, unknown>): Arrangements {
  return { widgets: cleanArrangement(settings.widgets), buttons: cleanArrangement(settings.buttons), icons: cleanArrangement(settings.icons) };
}

/** A drag changes the order many times: what the notch saved meanwhile is older than what's on screen. */
const SETTLE_MS = 800;

/** How things are arranged, and a function that changes it: at once here, and in the notch. */
export function useArrangements(): [Arrangements, (change: Partial<Arrangements>) => void] {
  const [shown, setShown] = useState(() => readArrangements(savedSettings()));
  const settling = useRef<number | undefined>(undefined);
  const actions = useMemo(() => {
    // Afterwards, what was saved counts, whatever it is.
    const settled = () => {
      settling.current = undefined;
      setShown(readArrangements(savedSettings()));
    };
    return {
      saved: () => settling.current === undefined && settled(),
      change(change: Partial<Arrangements>) {
        setShown((s) => ({ ...s, ...change }));
        window.clearTimeout(settling.current);
        settling.current = window.setTimeout(settled, SETTLE_MS);
        sendArrangement(change).catch((e) => appError("arrange failed", e));
      },
    };
  }, []);
  useEffect(() => {
    window.addEventListener("storage", actions.saved);
    return () => {
      window.removeEventListener("storage", actions.saved);
      window.clearTimeout(settling.current);
      settling.current = undefined;
    };
  }, [actions]);
  return [shown, actions.change];
}
