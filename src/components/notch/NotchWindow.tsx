import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useArtworkColor } from "../../hooks/useArtworkColor";
import { useMediaSession } from "../../hooks/useMediaSession";
import {
  notifyReady,
  onFocusChanged,
  onHover,
  onOpenSettings,
  setHitRect,
  setWindowSize,
} from "../../services/windowService";
import { useCurrentArtwork, useMediaStore } from "../../stores/mediaStore";
import { useUiStore } from "../../stores/uiStore";
import { CompactView } from "./CompactView";
import { ExpandedView } from "./ExpandedView";
import { IdleView } from "./IdleView";
import { EASE_OUT, hitRect, MAX_PILL, PILL_SPRING, pillSize, radii, topGap, windowSize, type Size } from "./layout";
import { SettingsView } from "./SettingsView";

const AUTO_COLLAPSE_MS = 2500;
const HOVER_EXPAND_MS = 350;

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
  const [hovered, setHovered] = useState(false);

  const gap = topGap(settings.style, settings.topOffset);
  const size = pillSize(view, hasMedia);

  // The native window has one fixed size (fits the largest state), so nothing
  // native happens during an animation: it starts on the very next frame.
  const shownOnce = useRef(false);
  useEffect(() => {
    const ws = windowSize(MAX_PILL, gap);
    setWindowSize(ws.w, ws.h).then(() => {
      if (shownOnce.current) return;
      shownOnce.current = true;
      requestAnimationFrame(() => notifyReady());
    });
  }, [gap]);

  // Click-through outside the pill: while animating, the hit area covers both
  // the old and the new size; once settled, exactly the new size.
  const settled = useRef<Size>(size);
  useEffect(() => {
    const prev = settled.current;
    const union = { w: Math.max(prev.w, size.w), h: Math.max(prev.h, size.h) };
    const r = hitRect(union, gap);
    setHitRect(r.x, r.y, r.w, r.h);
  }, [size.w, size.h, gap]);
  const onSettled = () => {
    settled.current = size;
    const r = hitRect(size, gap);
    setHitRect(r.x, r.y, r.w, r.h);
  };

  // Collapse when the user clicks anywhere outside the notch; tray → Settings.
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

  // Hover comes from the native cursor watcher (DOM hover is unreliable while
  // the window is click-through).
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const off = onHover((inside) => {
      window.clearTimeout(timer.current);
      setHovered(inside);
      const { view: v, settings: s, setView: set } = useUiStore.getState();
      if (inside && v === "compact" && s.expandOnHover) {
        timer.current = window.setTimeout(() => set("expanded"), HOVER_EXPAND_MS);
      } else if (!inside && v === "expanded" && s.autoCollapse) {
        timer.current = window.setTimeout(() => set("compact"), AUTO_COLLAPSE_MS);
      }
    });
    return () => {
      window.clearTimeout(timer.current);
      off.then((f) => f());
    };
  }, []);
  // A view change (e.g. via click) cancels any pending hover timer.
  useEffect(() => window.clearTimeout(timer.current), [view]);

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

  const compact = view === "compact";
  const contentKey = `${view}-${view === "settings" ? "" : hasMedia}`;
  const label = compact
    ? `Top Notch${hasMedia ? (isPlaying ? ", playing" : ", paused") : ""}. Press Enter to expand.`
    : "Top Notch";

  return (
    <div className="notch-root" style={{ paddingTop: gap }}>
      <motion.div
        className="notch-pill"
        role={compact ? "button" : "group"}
        tabIndex={0}
        aria-label={label}
        aria-expanded={!compact}
        initial={false}
        animate={{
          width: size.w,
          height: size.h,
          scale: compact && hovered ? 1.035 : 1,
          ...radii(view, size, settings.style),
        }}
        transition={{ default: PILL_SPRING, scale: { type: "spring", stiffness: 500, damping: 32 } }}
        whileTap={compact ? { scale: 0.97 } : undefined}
        onAnimationComplete={onSettled}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        <AnimatePresence initial={false}>
          <motion.div
            key={contentKey}
            className="notch-content"
            style={{ width: size.w, height: size.h, x: "-50%" }}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12, ease: "easeOut" } }}
            transition={{ duration: 0.32, delay: 0.06, ease: EASE_OUT }}
          >
            {view === "settings" ? (
              <SettingsView />
            ) : !hasMedia ? (
              <IdleView expanded={view === "expanded"} />
            ) : view === "expanded" ? (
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
