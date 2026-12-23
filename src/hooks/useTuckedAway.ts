import { useEffect, useState } from "react";
import type { Size } from "../components/notch/layout";
import { onOverWindow, onShow, onTopEdge, watchOverWindow } from "../services/windowService";
import { useUiStore } from "../stores/uiStore";

/** Wait this long before it goes: the pointer may be on its way from the edge of the screen to the pill. */
const TUCK_AFTER_MS = 600;
const ASKED_FOR_MS = 3000;

/**
 * Settings → Behaviour → Hide over maximised windows: whether the collapsed pill
 * is out of the way, because it would cover the top of a window. `busy` is
 * anything that keeps it in sight. The pointer resting at the top of the screen
 * brings it back.
 */
export function useTuckedAway(collapsed: Size, gap: number, busy: boolean): boolean {
  const enabled = useUiStore((s) => s.settings.hideOverWindows);
  const [over, setOver] = useState(false);
  const [atEdge, setAtEdge] = useState(false);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    const offs = [onOverWindow(setOver), onTopEdge(setAtEdge)];
    return () => offs.forEach((off) => off.then((f) => f()));
  }, []);
  useEffect(() => {
    watchOverWindow(enabled ? collapsed.w : 0, gap + collapsed.h);
  }, [enabled, collapsed.w, collapsed.h, gap]);

  const free = enabled && over && !atEdge && !busy;
  useEffect(() => {
    if (!free) return setWaited(false);
    const t = window.setTimeout(() => setWaited(true), TUCK_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [free]);
  return free && waited;
}

/** True for a moment after the user asked to see the notch, which may be out of sight. */
export function useAskedFor(): boolean {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    let t: number | undefined;
    const off = onShow(() => {
      window.clearTimeout(t);
      setAsked(true);
      t = window.setTimeout(() => setAsked(false), ASKED_FOR_MS);
    });
    return () => {
      window.clearTimeout(t);
      off.then((f) => f());
    };
  }, []);
  return asked;
}
