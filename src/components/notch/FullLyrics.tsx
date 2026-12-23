import { memo, useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { useLyricLine } from "../../hooks/useLyrics";
import { useLyricsStore } from "../../stores/lyricsStore";
import { useMediaStore } from "../../stores/mediaStore";
import { useUiStore } from "../../stores/uiStore";
import { BreakDots, lyricsButtonTitle } from "./Lyrics";

/** After scrolling by hand, this long passes before the lyrics follow the song again. */
const FOLLOW_AGAIN_MS = 4000;
const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"];

/** Whether the expanded player shows the whole song's lyrics (it is then SIZES.expandedFullLyrics tall). */
export function useFullLyricsShown(): boolean {
  return useUiStore((s) => s.settings.lyrics && s.fullLyrics);
}

/**
 * The whole song. The line being sung stays in the middle, and clicking a line
 * plays from there; lyrics without times just scroll. Memoised, as the player
 * around it renders four times a second.
 */
export const FullLyrics = memo(function FullLyrics() {
  const status = useLyricsStore((s) => s.status);
  const lines = useLyricsStore((s) => s.lines);
  const timed = status === "synced";
  const { index } = useLyricLine(timed ? lines : null);
  const canSeek = useMediaStore((s) => s.state.controls.seek && s.state.timeline !== null);
  const send = useMediaStore((s) => s.send);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<typeof lines | null>(null);
  const followFrom = useRef(0);
  const scrolledByHand = () => {
    followFrom.current = Date.now() + FOLLOW_AGAIN_MS;
  };

  // The lines that were clicked to get here are gone: keep the keyboard working.
  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const opened = shown.current !== lines;
    shown.current = lines;
    if (!opened && Date.now() < followFrom.current) return;
    const line = el.children[index] as HTMLElement | undefined;
    const top = timed && line ? line.offsetTop - (el.clientHeight - line.offsetHeight) / 2 : 0;
    el.scrollTo({ top, behavior: opened ? "instant" : "auto" }); // "auto": as the style sheet says
  }, [lines, timed, index]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!SCROLL_KEYS.includes(e.key)) return;
    e.stopPropagation(); // the arrows scroll here, and don't change the volume
    scrolledByHand();
    // On a line, the arrows go to the one above or below.
    const from = document.activeElement;
    const to = e.key === "ArrowUp" ? from?.previousElementSibling : e.key === "ArrowDown" ? from?.nextElementSibling : null;
    if (from !== box.current && to instanceof HTMLElement) {
      e.preventDefault();
      to.focus();
    }
  };

  return (
    <div
      ref={box}
      className="lyrics-full"
      role="group"
      aria-label="Lyrics"
      tabIndex={-1}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
      onWheel={(e) => {
        e.stopPropagation();
        scrolledByHand();
      }}
      onTouchMove={scrolledByHand}
      onKeyDown={onKeyDown}
    >
      {lines.length === 0 && <p className="lyrics-message">{lyricsButtonTitle(status, false)}</p>}
      {lines.map((line, i) =>
        timed ? (
          <button
            key={i}
            type="button"
            className="lyrics-line"
            // By time: some songs have a translation with the same one.
            data-on={line.timeMs === lines[index]?.timeMs}
            disabled={!canSeek}
            tabIndex={i === Math.max(0, index) ? 0 : -1}
            onClick={() => {
              followFrom.current = 0;
              void send({ type: "seek", positionMs: line.timeMs });
            }}
          >
            {line.text || <BreakDots />}
          </button>
        ) : (
          <p key={i} className="lyrics-line">
            {line.text}
          </p>
        ),
      )}
    </div>
  );
});
