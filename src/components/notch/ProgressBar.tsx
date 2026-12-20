import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatTime } from "../../utils/formatTime";

interface Props {
  positionMs: number;
  durationMs: number;
  hasTimeline: boolean;
  seekable: boolean;
  accent: string | null;
  onSeek(positionMs: number): void;
}

const KEY_STEP_MS = 5_000;

export function ProgressBar({ positionMs, durationMs, hasTimeline, seekable, accent, onSeek }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const canSeek = seekable && hasTimeline && durationMs > 0;

  const shown = drag ?? positionMs;
  const ratio = durationMs > 0 ? Math.min(1, Math.max(0, shown / durationMs)) : 0;

  const ratioAt = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || r.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!canSeek || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(ratioAt(e.clientX) * durationMs);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag !== null) setDrag(ratioAt(e.clientX) * durationMs);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    const target = ratioAt(e.clientX) * durationMs;
    setDrag(null);
    onSeek(target);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = positionMs + KEY_STEP_MS;
    else if (e.key === "ArrowLeft") next = positionMs - KEY_STEP_MS;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = durationMs - 1_000;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    onSeek(Math.min(Math.max(0, next), durationMs));
  };

  const fill = accent ?? "var(--color-notch-accent)";

  return (
    // The times sit on the player's edges, in line with the artwork and the buttons
    // below; min-width keeps the bar from shifting as the digits change.
    <div className="flex items-center gap-3 text-[11px] font-medium tabular-nums text-notch-muted">
      <span className="min-w-6 text-left">{hasTimeline ? formatTime(shown) : "–:––"}</span>
      <div
        ref={track}
        className="progress group relative h-4 flex-1"
        data-seekable={canSeek}
        data-dragging={drag !== null}
        role="slider"
        tabIndex={canSeek ? 0 : -1}
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationMs / 1000)}
        aria-valuenow={Math.round(shown / 1000)}
        aria-valuetext={hasTimeline ? `${formatTime(shown)} of ${formatTime(durationMs)}` : "Unavailable"}
        aria-disabled={!canSeek}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={onKeyDown}
      >
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{ transform: `scaleX(${ratio})`, background: fill, transition: drag !== null ? "none" : undefined }}
          />
        </div>
        {canSeek && <div className="progress-thumb" style={{ left: `${ratio * 100}%` }} />}
      </div>
      <span className="min-w-6 text-right">{hasTimeline ? formatTime(durationMs) : "–:––"}</span>
    </div>
  );
}
