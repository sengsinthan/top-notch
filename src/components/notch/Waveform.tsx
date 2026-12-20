import { useEffect, useRef } from "react";
import { useAudioLevelStore } from "../../stores/audioLevelStore";

interface Props {
  playing: boolean;
  color?: string | null;
  height?: number;
  bars?: number;
}

// One shared low-rate ticker for every waveform. A looping CSS animation would
// make the transparent window repaint at the display refresh rate (~12% of a
// core in the GPU process); ~10 updates per second looks the same at this size.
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

/** Middle bars a little taller, like a spectrum's mid range. */
export function barWeight(i: number, bars: number): number {
  return 0.72 + 0.28 * Math.sin((Math.PI * (i + 0.5)) / bars);
}

/**
 * The next height of a bar from the live level: rises at once, falls back
 * smoothly. `jitter` (0–1) keeps the bars from moving in lockstep.
 */
export function nextBarHeight(shown: number, level: number, weight: number, jitter: number): number {
  const target = REST + (1 - REST) * Math.min(1, level * weight * (0.78 + 0.22 * jitter));
  return target >= shown ? target : shown + (target - shown) * 0.45;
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
      els.forEach((el) => el?.style.removeProperty("transform"));
      return;
    }
    const shown = els.map(() => REST);
    const live = () => {
      const level = useAudioLevelStore.getState().level;
      if (level === null) return false;
      const t = performance.now() / 1000;
      els.forEach((el, i) => {
        if (!el) return;
        const jitter = 0.5 + 0.5 * Math.sin(t * (5.1 + i * 1.37) + i * 2.1);
        shown[i] = nextBarHeight(shown[i], level, barWeight(i, els.length), jitter);
        el.style.transform = `scaleY(${shown[i].toFixed(2)})`;
      });
      return true;
    };
    // New levels draw at once; the ticker keeps falling bars moving when the
    // level stops changing (silence is only reported once).
    const offLevel = useAudioLevelStore.subscribe(() => void live());
    const offTick = subscribe((t) => {
      if (live()) return;
      els.forEach((el, i) => {
        if (!el) return;
        const v = 0.28 + 0.72 * Math.abs(Math.sin(t * (2.3 + i * 0.61) + i * 1.7) * Math.sin(t * (0.8 + i * 0.29) + i));
        el.style.transform = `scaleY(${v.toFixed(2)})`;
      });
    });
    return () => {
      offLevel();
      offTick();
    };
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
