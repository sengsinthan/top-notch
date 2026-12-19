import { AnimatePresence, motion } from "framer-motion";
import { EASE_OUT } from "./layout";
import { MusicIcon } from "./icons";

interface Props {
  src: string | null;
  size: number;
  radius: number;
  /** Shrink slightly while paused, like Apple Music. */
  dimmed?: boolean;
  loading?: boolean;
  label?: string;
}

export function AlbumArtwork({ src, size, radius, dimmed = false, loading = false, label }: Props) {
  return (
    <motion.div
      className="relative shrink-0 overflow-hidden bg-notch-2"
      style={{ width: size, height: size, borderRadius: radius }}
      animate={{ scale: dimmed ? 0.92 : 1, opacity: loading ? 0.6 : 1 }}
      transition={{ duration: 0.35, ease: EASE_OUT }}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      <AnimatePresence initial={false}>
        {src ? (
          <motion.img
            key={src}
            src={src}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
            initial={{ opacity: 0, scale: 1.08, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
          />
        ) : (
          <motion.div
            key="placeholder"
            className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-700 to-zinc-900 text-notch-muted"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <MusicIcon size={Math.round(size * 0.45)} />
          </motion.div>
        )}
      </AnimatePresence>
      {loading && <div className="artwork-shimmer absolute inset-0" />}
    </motion.div>
  );
}
