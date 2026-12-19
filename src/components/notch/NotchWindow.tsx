import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useArtworkColor } from "../../hooks/useArtworkColor";
import { useMediaSession } from "../../hooks/useMediaSession";
import { notifyReady, onFocusChanged, onOpenSettings, setWindowSize } from "../../services/windowService";
import { useCurrentArtwork, useMediaStore } from "../../stores/mediaStore";
import { useUiStore, type View } from "../../stores/uiStore";
import { CompactView } from "./CompactView";
import { ExpandedView } from "./ExpandedView";
import { IdleView } from "./IdleView";
import { EASE_OUT, PILL_SPRING, pillSize, radii, topGap, windowSize, type Size } from "./layout";
import { SettingsView } from "./SettingsView";

const AUTO_COLLAPSE_MS = 2500;
const HOVER_EXPAND_MS = 350;

interface Shown {
  view: View;
  hasMedia: boolean;
  size: Size;
}

export function NotchWindow() {
  useMediaSession();

  const view = useUiStore((s) => s.view);
  const setView = useUiStore((s) => s.setView);
  const settings = useUiStore((s) => s.settings);
  const hasMedia = useMediaStore((s) => s.loaded && s.state.sessionId !== null);
  const isPlaying = useMediaStore((s) => s.state.status === "playing");
  const send = useMediaStore((s) => s.send);
  const artwork = useCurrentArtwork();
  const accent = useArtworkColor(artwork, settings.tintFromArtwork);

  const gap = topGap(settings.style, settings.topOffset);
  const target = pillSize(view, hasMedia);

  // What is rendered lags `target` until the native window is big enough for it.
  const [shown, setShown] = useState<Shown>({ view, hasMedia, size: target });
  const ready = useRef(false);

  // Phase 1 of a transition: grow the window to fit both the old and new pill,
  // then render the new pill (which animates). Phase 2 (after the animation):
  // shrink the window to the new pill exactly. See onAnimationComplete.
  useEffect(() => {
    let cancelled = false;
    const union = { w: Math.max(shown.size.w, target.w), h: Math.max(shown.size.h, target.h) };
    setWindowSize(windowSize(union, gap).w, windowSize(union, gap).h).then(() => {
      if (!cancelled) setShown({ view, hasMedia, size: target });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, hasMedia, target.w, target.h, gap]);

  const fitWindow = useCallback(() => {
    const ws = windowSize(shown.size, gap);
    setWindowSize(ws.w, ws.h);
  }, [shown.size, gap]);

  // First frame: size the window, then reveal it (avoids any flash).
  useEffect(() => {
    if (ready.current) return;
    ready.current = true;
    const ws = windowSize(shown.size, gap);
    setWindowSize(ws.w, ws.h).then(() => requestAnimationFrame(() => notifyReady()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Collapse when the user clicks anywhere outside the notch.
  useEffect(() => {
    const off = onFocusChanged((focused) => {
      if (!focused) useUiStore.getState().setView("compact");
    });
    const off2 = onOpenSettings(() => useUiStore.getState().setView("settings"));
    return () => {
      off.then((f) => f());
      off2.then((f) => f());
    };
  }, []);

  // Pointer-driven auto collapse / hover expand.
  const timer = useRef<number | undefined>(undefined);
  const clearTimer = () => window.clearTimeout(timer.current);
  useEffect(() => clearTimer, []);
  const onPointerEnter = () => {
    clearTimer();
    if (view === "compact" && settings.expandOnHover) {
      timer.current = window.setTimeout(() => setView("expanded"), HOVER_EXPAND_MS);
    }
  };
  const onPointerLeave = () => {
    clearTimer();
    if (view === "expanded" && settings.autoCollapse) {
      timer.current = window.setTimeout(() => setView("compact"), AUTO_COLLAPSE_MS);
    }
  };

  const onClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("button, input, [role=slider]")) return;
    if (view === "compact") setView("expanded");
    else if (view === "expanded") setView("compact");
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const onControl = (e.target as HTMLElement).closest("button, input, [role=slider]");
    if (e.key === "Escape") {
      e.preventDefault();
      setView(view === "settings" ? "expanded" : "compact");
    } else if ((e.key === "Enter" || e.key === " ") && !onControl) {
      e.preventDefault();
      if (view === "compact") setView("expanded");
      else if (view === "expanded" && hasMedia) send({ type: "toggle" });
    } else if (e.key.toLowerCase() === "k" && hasMedia && view !== "settings") {
      send({ type: "toggle" });
    }
  };

  const contentKey = `${shown.view}-${shown.view === "settings" ? "" : shown.hasMedia}`;
  const label =
    shown.view === "compact"
      ? `Top Notch${hasMedia ? (isPlaying ? ", playing" : ", paused") : ""}. Press Enter to expand.`
      : "Top Notch";

  return (
    <div className="notch-root" style={{ paddingTop: gap }}>
      <motion.div
        className="notch-pill"
        role={shown.view === "compact" ? "button" : "group"}
        tabIndex={0}
        aria-label={label}
        aria-expanded={shown.view !== "compact"}
        initial={false}
        animate={{ width: shown.size.w, height: shown.size.h, ...radii(shown.view, shown.size, settings.style) }}
        transition={PILL_SPRING}
        whileHover={shown.view === "compact" ? { scale: 1.035 } : undefined}
        whileTap={shown.view === "compact" ? { scale: 0.97 } : undefined}
        onAnimationComplete={fitWindow}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
      >
        <AnimatePresence initial={false}>
          <motion.div
            key={contentKey}
            className="notch-content"
            style={{ width: shown.size.w, height: shown.size.h, x: "-50%" }}
            initial={{ opacity: 0, scale: 0.94, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.97, filter: "blur(4px)", transition: { duration: 0.12 } }}
            transition={{ duration: 0.3, delay: 0.05, ease: EASE_OUT }}
          >
            {shown.view === "settings" ? (
              <SettingsView />
            ) : !shown.hasMedia ? (
              <IdleView expanded={shown.view === "expanded"} />
            ) : shown.view === "expanded" ? (
              <ExpandedView artwork={artwork} accent={accent} />
            ) : (
              <CompactView artwork={artwork} accent={accent} />
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
