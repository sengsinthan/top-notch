import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

interface Props {
  text: string;
  className?: string;
  /** Scroll only while true (e.g. when expanded). */
  active?: boolean;
}

/** Single-line text that gently scrolls back and forth when it doesn't fit. */
export function Marquee({ text, className = "", active = true }: Props) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    const measure = () => setOverflow(Math.max(0, Math.ceil(i.scrollWidth - o.clientWidth)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    return () => ro.disconnect();
  }, [text]);

  const scrolling = active && overflow > 2;
  const style = scrolling
    ? ({
        "--marquee-distance": `-${overflow}px`,
        "--marquee-duration": `${Math.max(6, overflow / 22 + 4)}s`,
      } as CSSProperties)
    : undefined;

  return (
    <div ref={outer} className={`marquee ${className}`} data-overflow={overflow > 2} title={text}>
      <span ref={inner} className={scrolling ? "marquee-inner scrolling" : "marquee-inner"} style={style}>
        {text}
      </span>
    </div>
  );
}
