import { useEffect, useRef } from "react";
import { useAudioLevelStore } from "../../stores/audioLevelStore";

interface Props {
  playing: boolean;
  color?: string | null;
  height?: number;
  bars?: number;
}

// One shared low-rate ticker for every waveform: it drives every bar update,
// live levels and the fallback animation alike. A looping CSS animation would
// make the transparent window repaint at the display refresh rate (~12% of a
// core in the GPU process); ~10 updates per second looks the same at this size.
// The native meter (src-tauri/src/media/meter.rs) reads at the same rate.
const TICK_MS = 100;
const subscribers = new Set<(t: number) => void>();
let timer: number | undefined;

function subscribe(fn: (t: number) => void): () => void {
  subscribers.add(fn);
  if (timer === undefined) {
    timer = window.setInterval(() => {
      const t = performance.now() / 1000;
      subscribers.forEach((f) => f(t));
    }, TICK_MS);
  }
  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Bar height when silent (matches the paused look). */
export const REST = 0.22;

/** How many steps bar `i` is from the middle (0 for the middle bar or two). */
export function rippleDistance(i: number, bars: number): number {
  return Math.floor(Math.abs(i - (bars - 1) / 2));
}

/** The middle is tallest and brightest; each step out a little less. */
export function barWeight(distance: number): number {
  return 1 - 0.16 * distance;
}
export function barOpacity(distance: number): number {
  return 1 - 0.18 * distance;
}

/**
 * Eases a bar toward the height for `level`: quick to rise, slower to fall,
 * so beats read clearly without snapping. One step per tick, 10 a second.
 */
export function nextBarHeight(shown: number, level: number, weight: number): number {
  const target = REST + (1 - REST) * Math.min(1, Math.max(0, level) * weight);
  return shown + (target - shown) * (target > shown ? 0.79 : 0.44);
}

/** Levels newest first; the middle bar shows the newest, each step out an older one. */
export function pushLevel(history: number[], level: number, keep: number): number[] {
  return [level, ...history].slice(0, keep);
}

/**
 * Equaliser-style bars; static when paused. While the player's loudness is
 * being measured they follow it; otherwise (audio not found) they animate.
 */
export function Waveform({ playing, color, height = 14, bars = 5 }: Props) {
  const refs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const els = refs.current;
    if (!playing || reducedMotion()) {
      els.forEach((el) => {
        el?.style.removeProperty("transform");
        el?.style.removeProperty("opacity");
      });
      return;
    }
    const n = els.length;
    const distance = els.map((_, i) => rippleDistance(i, n));
    const keep = Math.max(...distance) + 1;
    const shown = els.map(() => REST);
    let history: number[] = [];
    // A ripple from the middle: each new level enters at the centre and moves
    // one bar outward per step, so beats spread out instead of every bar
    // jumping together.
    const step = (level: number) => {
      history = pushLevel(history, level, keep);
      els.forEach((el, i) => {
        if (!el) return;
        const d = distance[i];
        shown[i] = nextBarHeight(shown[i], history[d] ?? 0, barWeight(d));
        el.style.transform = `scaleY(${shown[i].toFixed(3)})`;
        el.style.opacity = String(barOpacity(d));
      });
    };
    const offTick = subscribe((t) => {
      const level = useAudioLevelStore.getState().level;
      if (level !== null) {
        // Every step comes from the ticker, with the latest level, so steps
        // stay evenly spaced however the levels arrive. The meter sends only
        // changes: a level that hasn't changed is simply stepped again.
        step(level);
        return;
      }
      els.forEach((el) => el?.style.removeProperty("opacity"));
      els.forEach((el, i) => {
        if (!el) return;
        const v = 0.28 + 0.72 * Math.abs(Math.sin(t * (2.3 + i * 0.61) + i * 1.7) * Math.sin(t * (0.8 + i * 0.29) + i));
        el.style.transform = `scaleY(${v.toFixed(2)})`;
      });
    });
    return offTick;
  }, [playing, bars]);

  return (
    <div
      className="waveform"
      data-playing={playing}
      style={{ height, color: color ?? "var(--color-notch-fg)" }}
      aria-hidden="true"
    >
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} ref={(el) => void (refs.current[i] = el)} />
      ))}
    </div>
  );
}
