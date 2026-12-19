import { useEffect, useRef } from "react";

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

/** Equaliser-style bars; static when paused. */
export function Waveform({ playing, color, height = 14, bars = 5 }: Props) {
  const refs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const els = refs.current;
    if (!playing || reducedMotion()) {
      els.forEach((el) => el?.style.removeProperty("transform"));
      return;
    }
    return subscribe((t) => {
      els.forEach((el, i) => {
        if (!el) return;
        const v = 0.28 + 0.72 * Math.abs(Math.sin(t * (2.3 + i * 0.61) + i * 1.7) * Math.sin(t * (0.8 + i * 0.29) + i));
        el.style.transform = `scaleY(${v.toFixed(2)})`;
      });
    });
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
