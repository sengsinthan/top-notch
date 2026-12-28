import { motion } from "framer-motion";
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...rest }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const PlayIcon = (p: P) => (
  <Svg {...p}>
    <path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1l11.2-7.2a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8Z" />
  </Svg>
);

export const PauseIcon = (p: P) => (
  <Svg {...p}>
    <rect x="5.5" y="4" width="4.6" height="16" rx="1.4" />
    <rect x="13.9" y="4" width="4.6" height="16" rx="1.4" />
  </Svg>
);

export const StopIcon = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="5" width="14" height="14" rx="2.6" />
  </Svg>
);

export const NextIcon = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 6.6v10.8c0 .8.9 1.3 1.6.8L12 13v4.4c0 .8.9 1.3 1.6.8l8-5.4a1 1 0 0 0 0-1.6l-8-5.4c-.7-.5-1.6 0-1.6.8V11L4.1 5.8c-.7-.5-1.6 0-1.6.8Z" />
  </Svg>
);

export const PreviousIcon = (p: P) => (
  <Svg {...p} style={{ transform: "scaleX(-1)", ...p.style }}>
    <path d="M2.5 6.6v10.8c0 .8.9 1.3 1.6.8L12 13v4.4c0 .8.9 1.3 1.6.8l8-5.4a1 1 0 0 0 0-1.6l-8-5.4c-.7-.5-1.6 0-1.6.8V11L4.1 5.8c-.7-.5-1.6 0-1.6.8Z" />
  </Svg>
);

/** A circular arrow around the seconds it skips. */
export const SkipIcon = ({ back, ...p }: P & { back?: boolean }) => (
  <Svg {...p}>
    <path
      d="M18.9 9A8 8 0 1 1 12 5M9.9 2.2 12.8 5 9.9 7.8"
      transform={back ? "matrix(-1 0 0 1 24 0)" : undefined}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <text x="12" y="16" textAnchor="middle" fontSize="8.4" fontWeight="700">
      10
    </text>
  </Svg>
);

export const MusicIcon = (p: P) => (
  <Svg {...p}>
    <path d="M19 3.2v11.3a3 3 0 1 1-1.8-2.8V7.4l-8 1.7v7.6a3 3 0 1 1-1.8-2.8V5.6c0-.5.3-.9.8-1l9.6-2.2c.6-.1 1.2.3 1.2.8Z" />
  </Svg>
);

export const GearIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Svg>
);

export const AlertIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5v.01" />
  </Svg>
);

/** Speaker with 0–2 waves for the level; crossed out at 0. */
export const VolumeIcon = ({ level, ...p }: P & { level: number }) => (
  <Svg {...p}>
    <path d="M4 9.2v5.6c0 .6.4 1 1 1h2.6l4.6 3.9c.6.5 1.6.1 1.6-.8V5.1c0-.9-1-1.3-1.6-.8L7.6 8.2H5c-.6 0-1 .4-1 1Z" />
    {level <= 0 ? (
      <path d="m17 9.5 5 5m0-5-5 5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
    ) : (
      <>
        <path d="M16.6 9.2a4 4 0 0 1 0 5.6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
        {level > 0.5 && (
          <path d="M19.2 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
        )}
      </>
    )}
  </Svg>
);

export const ShuffleIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 3h5v5" />
    <path d="M4 20 21 3" />
    <path d="M21 16v5h-5" />
    <path d="m15 15 6 6" />
    <path d="M4 4l5 5" />
  </Svg>
);

/** Repeat; with `one`, a small 1 in the middle (repeat this track). */
export const RepeatIcon = ({ one, ...p }: P & { one?: boolean }) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    {/* Always drawn so it can scale and fade in for "this track". */}
    <motion.path
      d="M11 10.5 12.5 9.5V14.5"
      strokeWidth={1.8}
      style={{ transformBox: "fill-box", transformOrigin: "center" }}
      initial={false}
      animate={{ opacity: one ? 1 : 0, scale: one ? 1 : 0.3 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
    />
  </Svg>
);

/** A key cap: an up arrow for Caps Lock, "1" for Num Lock; dimmed when off. */
export const LockKeyIcon = ({ lockKey, on, ...p }: P & { lockKey: "capsLock" | "numLock"; on: boolean }) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" opacity={on ? 1 : 0.55}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    {lockKey === "capsLock" ? (
      <path d="M12 7.5 8 12h2.4v3.5h3.2V12H16Z" />
    ) : (
      <path d="M10.5 9.2 12.5 7.8v8.4" />
    )}
  </Svg>
);

/** A speech bubble with two lines of text: lyrics. */
export const LyricsIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.2c-.5.4-1.3 0-1.3-.6V17A2.5 2.5 0 0 1 4 14.5Z" />
    <path d="M8 9h8M8 12.5h5" />
  </Svg>
);

/** A battery filled to `level` (0–1), with a lightning bolt while charging. */
export const BatteryIcon = ({ level, charging, ...p }: P & { level: number; charging?: boolean }) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round">
    <rect x="2.5" y="7" width="17" height="10" rx="2.6" />
    <path d="M21.5 10.5v3" strokeLinecap="round" strokeWidth={1.8} />
    {charging ? (
      <path d="M11.8 8.6 8.9 12.5h2.6l-.6 2.9 2.9-3.9h-2.6Z" fill="currentColor" stroke="none" />
    ) : (
      <rect x="4.5" y="9" width={Math.max(1, 13 * Math.min(1, Math.max(0, level)))} height="6" rx="1.2" fill="currentColor" stroke="none" />
    )}
  </Svg>
);

/** A crescent moon: Do Not Disturb. */
export const MoonIcon = (p: P) => (
  <Svg {...p}>
    <path d="M20.4 14.6A8.6 8.6 0 0 1 9.4 3.6a.6.6 0 0 0-.8-.7 9.4 9.4 0 1 0 12.5 12.5.6.6 0 0 0-.7-.8Z" />
  </Svg>
);

/** A small "z z": the sleep timer. */
export const SleepIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 10h6l-6 7h6" />
    <path d="M14 4h6l-6 7h6" />
  </Svg>
);

/** A tick: the chosen accent swatch. */
export const CheckIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);

/** A microphone; crossed out with `off` (muted). */
export const MicIcon = ({ off, ...p }: P & { off?: boolean }) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    {off && <path d="M4 3.5 20 19.5" />}
  </Svg>
);

/** A video camera. */
export const CameraIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round">
    <rect x="2.5" y="6.5" width="13" height="11" rx="2.6" />
    <path d="m15.5 10.5 5.1-2.9c.4-.2.9.1.9.5v7.8c0 .4-.5.7-.9.5l-5.1-2.9Z" />
  </Svg>
);

/** An inbox tray: the file shelf. */
export const ShelfIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.5 13.5 6 5.6A2 2 0 0 1 7.9 4.2h8.2A2 2 0 0 1 18 5.6l2.5 7.9" />
    <path d="M3.5 13.5V18a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4.5h-5a3 3 0 0 1-6 0Z" />
  </Svg>
);

/** A plugin's own icon (the path from its manifest), or a puzzle piece. */
export const PluginIcon = ({ path, ...p }: Omit<P, "path"> & { path: string | null }) => (
  <Svg {...p}>
    <path
      fillRule="evenodd"
      d={path ?? "M10 3.5a2 2 0 0 1 4 0V5h4a1.5 1.5 0 0 1 1.5 1.5V10H18a2 2 0 0 0 0 4h1.5v4.500A1.5 1.5 0 0 1 18 20h-4v-1.500a2 2 0 0 0-4 0V20H6a1.5 1.5 0 0 1-1.500-1.500V14H6a2 2 0 0 0 0-4H4.500V6.500A1.500 1.500 0 0 1 6 5h4Z"}
    />
  </Svg>
);

/** Six dots: drag here. */
export const GripIcon = (p: P) => (
  <Svg {...p}>
    {[6, 12, 18].flatMap((y) => [<circle key={`l${y}`} cx="9" cy={y} r="1.7" />, <circle key={`r${y}`} cx="15" cy={y} r="1.7" />])}
  </Svg>
);

/** A cross: remove or close. */
export const CloseIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
    <path d="M7 7l10 10M17 7 7 17" />
  </Svg>
);

export const ChevronIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9.5l6 6 6-6" />
  </Svg>
);

/** A page with a folded corner: a file without an icon of its own. */
export const FileIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round">
    <path d="M6 3.5h8l4.5 4.5v12a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z" />
    <path d="M14 3.5V8h4.5" />
  </Svg>
);

/** A folder. */
export const FolderIcon = (p: P) => (
  <Svg {...p} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round">
    <path d="M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.4l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v9.3A1.5 1.5 0 0 1 19 19.5H5a1.5 1.5 0 0 1-1.5-1.5Z" />
  </Svg>
);
