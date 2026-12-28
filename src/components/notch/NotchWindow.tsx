import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type WheelEvent, type CSSProperties, type ReactNode } from "react";
import { featureView, HudWatcher, useFeatureRows, useFeatures, useFeatureSize } from "../../features";
import { Items } from "../../features/items";
import { useFirstWidget, useShownWidgets } from "../../features/widgets";
import { useArtworkColor } from "../../hooks/useArtworkColor";
import { accentColor } from "../../utils/theme";
import { useAutoUpdate } from "../../hooks/useAutoUpdate";
import { useGlobalHotkeys } from "../../hooks/useGlobalHotkeys";
import { useMediaSession } from "../../hooks/useMediaSession";
import { useTrackPeek } from "../../hooks/useTrackPeek";
import { useLyrics } from "../../hooks/useLyrics";
import { usePlayerRows, usePlayers } from "../../hooks/usePlayers";
import {
  notifyReady,
  onFocusChanged,
  onFullscreen,
  onHover,
  onOpenSettings,
  setDisplay,
  setHitRect,
  setWindowSize,
} from "../../services/windowService";
import { useCurrentArtwork, useMediaStore } from "../../stores/mediaStore";
import { useSystemStatus } from "../../hooks/useSystemStatus";
import { useSleepTimer } from "../../hooks/useSleepTimer";
import { useAutoPause } from "../../hooks/useAutoPause";
import { useAskedFor, useTuckedAway } from "../../hooks/useTuckedAway";
import { showsUpdateRow, useUpdateStore } from "../../stores/updateStore";
import { useWhatsNew, useWhatsNewVersion } from "../../hooks/useWhatsNew";
import { useAudioMeter } from "../../hooks/useAudioMeter";
import { STEP, useVolumeStore, wheelStep } from "../../stores/volumeStore";
import { MUSIC, useUiStore } from "../../stores/uiStore";
import { CompactView } from "./CompactView";
import { useFullLyricsShown } from "./FullLyrics";
import { IdleView } from "./IdleView";
import { useLyricsPanelShown } from "./Lyrics";
import { PeekView } from "./PeekView";
import { EASE_OUT, hitRect, MARGIN_BOTTOM, MAX_PILL, PILL_SPRING, pillSize, radii, ROW_HEIGHT, topGap, windowSize, type Size, type SizeOptions } from "./layout";
import { SettingsView } from "./SettingsView";
import { VolumeHud } from "./VolumeHud";
import { NotchButtons } from "./WidgetFrame";
import { WidgetStack } from "./WidgetStack";

const AUTO_COLLAPSE_MS = 2500;
const HOVER_EXPAND_MS = 350;
/** With "hide when nothing is playing", how long playback must be stopped/paused first. */
const IDLE_HIDE_MS = 30_000;

const notchButtons = (without?: string[]) => <Items kind="buttons" without={without} />;

export function NotchWindow() {
  useMediaSession();
  useTrackPeek();
  useGlobalHotkeys();
  useAutoUpdate();
  useWhatsNew();
  useLyrics();
  usePlayers();
  useSystemStatus();
  useSleepTimer();
  useAutoPause();
  useFeatures();
  useFirstWidget();

  const view = useUiStore((s) => s.view);
  const setView = useUiStore((s) => s.setView);
  const settings = useUiStore((s) => s.settings);
  const hasMedia = useMediaStore((s) => s.loaded && s.state.sessionId !== null);
  const isPlaying = useMediaStore((s) => s.state.status === "playing");
  const send = useMediaStore((s) => s.send);
  const artwork = useCurrentArtwork();
  // Sampled whatever the accent, so the Artwork swatch in Settings shows the real colour.
  const artworkHue = useArtworkColor(artwork, true);
  useEffect(() => {
    useUiStore.setState({ artworkHue });
  }, [artworkHue]);
  const accent = accentColor(settings.accent, settings.theme, artworkHue);
  const hovered = useUiStore((s) => s.hovered);
  const loaded = useMediaStore((s) => s.loaded);
  const sessionId = useMediaStore((s) => s.state.sessionId);
  const nudgeVolume = useVolumeStore((s) => s.nudge);
  // A pop-up (a feature's, or the player's volume from a shortcut) briefly
  // brings back a pill hidden by "hide when nothing is playing".
  const playerHud = useVolumeStore((s) => s.visible);
  const [featureHud, setFeatureHud] = useState(false);
  // So does asking for it: tray → Show, or starting Top Notch again.
  const asked = useAskedFor();
  const hudShowing = playerHud || featureHud || asked;

  const gap = topGap(settings.style, settings.topOffset);
  const settingsTab = useUiStore((s) => s.settingsTab);
  const updateRow = useUpdateStore((s) => showsUpdateRow(s.status));
  const whatsNewRow = useWhatsNewVersion() !== null;
  const lyricsPanel = useLyricsPanelShown();
  const fullLyrics = useFullLyricsShown();
  const playerRows = usePlayerRows().length;
  // The new song, the features, and quiet hours.
  const alertRows = 1 + useFeatureRows("alerts") + Number(settings.dndMode === "scheduled");
  const behaviourRows = useFeatureRows("behaviour");
  const hotkeysInUse = useUiStore((s) => s.hotkeysInUse);
  const shortcutWarnRows = settings.globalHotkeys
    ? Object.values(settings.shortcuts).filter((k) => k !== "" && hotkeysInUse.includes(k)).length
    : 0;
  const FeatureContent = featureView(view)?.Component;
  const featureSize = useFeatureSize(view);
  // The expanded notch: one widget open, and a row for each of the others. (The one that was open may be gone.)
  const shownWidgets = useShownWidgets();
  const chosen = useUiStore((s) => s.widget);
  const openWidget = shownWidgets.some((w) => w.id === chosen) ? chosen : MUSIC;
  // The whole song's lyrics have the notch to themselves.
  const widgets = openWidget === MUSIC && hasMedia && fullLyrics ? shownWidgets.filter((w) => w.id === MUSIC) : shownWidgets;
  const sizes: SizeOptions = {
    extraRows: Number(updateRow) + Number(whatsNewRow),
    distanceRow: settings.style === "island",
    playerRows,
    alertRows,
    behaviourRows,
    shortcutWarnRows,
    widget: openWidget !== MUSIC,
    rows: widgets.length - 1,
    lyrics: lyricsPanel,
    fullLyrics,
    feature: featureSize,
  };
  const size = pillSize(view, hasMedia, settingsTab, sizes);
  const openHeight = pillSize("expanded", hasMedia, settingsTab, { ...sizes, rows: 0, feature: null }).h;
  const scrolls = openHeight + (widgets.length - 1) * ROW_HEIGHT > MAX_PILL.h;
  // "Hide when nothing is playing": after playback has been stopped or paused for
  // a while (immediately when no player is open), the pill animates away and the
  // whole window becomes click-through. It returns as soon as playback starts;
  // tray → Settings still opens it.
  const notPlaying = loaded && (!hasMedia || !isPlaying);
  const [idleLong, setIdleLong] = useState(false);
  useEffect(() => {
    if (!notPlaying) return setIdleLong(false);
    if (!hasMedia) return setIdleLong(true);
    const t = window.setTimeout(() => setIdleLong(true), IDLE_HIDE_MS);
    return () => window.clearTimeout(t);
  }, [notPlaying, hasMedia]);
  const idleHidden = settings.hideWhenIdle && idleLong && (view === "compact" || view === "peek") && !hudShowing;
  // "Hide over maximised windows": the same, sliding up out of the way.
  const tucked = useTuckedAway(pillSize("compact", hasMedia), gap, hovered || view !== "compact" || hudShowing);
  const hidden = idleHidden || tucked;
  // Out of sight, the content goes too, so that nothing in it keeps working.
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!hidden) setGone(false);
  }, [hidden]);
  // Follow the player's loudness only while its waveform can be seen.
  const waveform = view !== "settings" && !(view === "expanded" && openWidget !== MUSIC);
  useAudioMeter(isPlaying && hasMedia && !hidden && waveform ? sessionId : null);

  // Declared before the size effect so the monitor is set before the first placement.
  useEffect(() => {
    setDisplay(settings.display);
  }, [settings.display]);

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
    if (hidden) return setHitRect(0, 0, 0, 0);
    const prev = settled.current;
    const union = { w: Math.max(prev.w, size.w), h: Math.max(prev.h, size.h) };
    const r = hitRect(union, gap);
    setHitRect(r.x, r.y, r.w, r.h);
  }, [size.w, size.h, gap, hidden]);
  const onSettled = () => {
    settled.current = size;
    if (hidden) return setGone(true);
    const r = hitRect(size, gap);
    setHitRect(r.x, r.y, r.w, r.h);
  };

  // Collapse when the user clicks anywhere outside the notch; tray → Settings.
  useEffect(() => {
    const off = onFocusChanged((focused) => {
      if (!focused) useUiStore.getState().setView("compact");
    });
    const off2 = onOpenSettings(() => useUiStore.getState().setView("settings"));
    const off3 = onFullscreen((fullscreen) => {
      const ui = useUiStore.getState();
      ui.setFullscreen(fullscreen);
      if (fullscreen) ui.setView("compact");
    });
    return () => {
      off.then((f) => f());
      off2.then((f) => f());
      off3.then((f) => f());
    };
  }, []);

  // Hover comes from the native cursor watcher (DOM hover is unreliable while
  // the window is click-through).
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const off = onHover((inside) => {
      window.clearTimeout(timer.current);
      const { view: v, settings: s, fullLyrics: full, setView: set, setHovered } = useUiStore.getState();
      // The whole song's lyrics are for reading along, wherever the pointer is.
      const reading = v === "expanded" && full && s.lyrics && useMediaStore.getState().state.sessionId !== null;
      setHovered(inside);
      if (inside && v === "compact" && s.expandOnHover) {
        timer.current = window.setTimeout(() => set("expanded"), HOVER_EXPAND_MS);
      } else if (!inside && (v === "expanded" || featureView(v)) && s.autoCollapse && !reading) {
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
    if (view === "compact" || view === "peek") setView("expanded");
    else if (view === "expanded") setView("compact");
  };

  // Scroll over the notch: the player's own volume (not the system volume).
  const canVolume = hasMedia && sessionId !== null && view !== "settings" && !FeatureContent && !hidden;
  const onWheel = (e: WheelEvent) => {
    // More widgets than fit: the wheel scrolls them.
    if ((e.target as HTMLElement).closest("[data-scrolls=true]")) return;
    if (!canVolume || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const delta = wheelStep(e.deltaY, e.deltaMode);
    if (delta !== 0) nudgeVolume(sessionId, delta);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const onControl = (e.target as HTMLElement).closest("button, input, [role=slider]");
    if (e.key === "Escape") {
      e.preventDefault();
      if (view === "expanded" && fullLyrics) {
        useUiStore.getState().setFullLyrics(false);
        // What had the focus is gone: the next key must still reach the notch.
        (e.currentTarget as HTMLElement).focus();
      } else setView(view === "settings" ? "expanded" : "compact");
    } else if ((e.key === "Enter" || e.key === " ") && !onControl) {
      e.preventDefault();
      if (view === "compact" || view === "peek") setView("expanded");
      else if (view === "expanded" && hasMedia && openWidget === MUSIC) send({ type: "toggle" });
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !onControl && canVolume) {
      e.preventDefault();
      nudgeVolume(sessionId, e.key === "ArrowUp" ? STEP : -STEP);
    } else if (e.key.toLowerCase() === "k" && hasMedia && view !== "settings") {
      send({ type: "toggle" });
    }
  };

  const compact = view === "compact" || view === "peek";
  // The stack stays while its widgets change; the music on its own is a different size with and without a track.
  const stacked = view === "expanded" && widgets.length > 1;
  const contentKey = `${view}-${view === "settings" || FeatureContent || stacked ? "" : hasMedia}`;
  const label = compact
    ? `Top Notch${hasMedia ? (isPlaying ? ", playing" : ", paused") : ""}. Press Enter to expand.`
    : "Top Notch";

  return (
    <div
      className="notch-root"
      data-theme={settings.theme}
      data-accent={accent ? "on" : "off"}
      style={{ paddingTop: gap, ...(accent ? { "--accent": accent } : {}) } as CSSProperties}
    >
      <HudWatcher onChange={setFeatureHud} />
      <motion.div
        className="notch-pill"
        role={compact ? "button" : "group"}
        tabIndex={0}
        aria-label={label}
        aria-expanded={!compact}
        aria-hidden={hidden || undefined}
        style={{ pointerEvents: hidden ? "none" : undefined }}
        initial={false}
        animate={{
          width: size.w,
          height: size.h,
          scale: idleHidden ? 0.6 : view === "compact" && hovered ? 1.035 : 1,
          y: tucked ? -(gap + size.h + MARGIN_BOTTOM) : 0,
          opacity: hidden ? 0 : 1,
          ...radii(view, size, settings.style),
        }}
        transition={{
          default: PILL_SPRING,
          scale: { type: "spring", stiffness: 500, damping: 32 },
          opacity: { duration: 0.25, ease: "easeOut" },
        }}
        whileTap={compact ? { scale: 0.97 } : undefined}
        onAnimationComplete={onSettled}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onWheel={onWheel}
      >
        {!(hidden && gone) && (
          <AnimatePresence initial={false}>
            <NotchContent key={contentKey} w={size.w} h={size.h}>
              {view === "settings" ? (
                <SettingsView />
              ) : FeatureContent ? (
                <FeatureContent />
              ) : view === "expanded" ? (
                <NotchButtons value={notchButtons}>
                  <WidgetStack widgets={widgets} open={openWidget} openHeight={openHeight} scrolls={scrolls} hasMedia={hasMedia} artwork={artwork} accent={accent} />
                </NotchButtons>
              ) : !hasMedia ? (
                <IdleView expanded={false} />
              ) : view === "peek" ? (
                <PeekView artwork={artwork} accent={accent} />
              ) : (
                <CompactView artwork={artwork} accent={accent} />
              )}
            </NotchContent>
          </AnimatePresence>
        )}
        {view !== "settings" && !FeatureContent && !hidden && <VolumeHud full={compact} height={stacked && widgets[widgets.length - 1].id !== openWidget ? ROW_HEIGHT - 1 : undefined} accent={accent} player={canVolume} />}
      </motion.div>
    </div>
  );
}

/**
 * One view inside the pill: zooms in when it opens, out when it leaves. It's a
 * GPU layer only while animating (see .notch-content in notch.css), so it is
 * drawn sharp once it settles.
 */
function NotchContent({ w, h, children }: { w: number; h: number; children: ReactNode }) {
  const [animating, setAnimating] = useState(true);
  return (
    <motion.div
      className="notch-content"
      data-animating={animating}
      style={{ width: w, height: h }}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12, ease: "easeOut" } }}
      transition={{ duration: 0.32, delay: 0.06, ease: EASE_OUT }}
      onAnimationStart={() => setAnimating(true)}
      onAnimationComplete={() => setAnimating(false)}
    >
      {children}
    </motion.div>
  );
}
