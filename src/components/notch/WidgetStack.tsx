import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import type { NotchWidget } from "../../features/widgets";
import type { WidgetProps } from "../../features/types";
import { useUiStore } from "../../stores/uiStore";
import { ChevronIcon } from "./icons";
import { EASE_OUT, PILL_SPRING, ROW_HEIGHT } from "./layout";

interface Props extends WidgetProps {
  widgets: NotchWidget[];
  /** The id of the open one. */
  open: string;
  openHeight: number;
  /** They don't all fit. */
  scrolls: boolean;
}

const FADE = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.25, delay: 0.06, ease: EASE_OUT } },
  exit: { opacity: 0, transition: { duration: 0.12, ease: "easeOut" } },
} as const;

/** The open notch: every widget below each other, one of them open and the others a row each. */
export function WidgetStack({ widgets, open, openHeight, scrolls, ...props }: Props) {
  return (
    <div className="widget-stack" data-scrolls={scrolls}>
      {widgets.map(({ id, name, Open, Row }) => (
        // With the pill's spring, so that the rows below move with its edge.
        <motion.section
          key={id}
          className="widget"
          aria-label={name}
          initial={false}
          animate={{ height: id === open ? openHeight : ROW_HEIGHT }}
          transition={PILL_SPRING}
        >
          <AnimatePresence initial={false}>
            {id === open ? (
              <motion.div key={`open-${props.hasMedia}`} className="absolute inset-x-0 top-0" style={{ height: openHeight }} {...FADE}>
                <Open {...props} />
              </motion.div>
            ) : (
              <motion.div key="row" className="absolute inset-0" {...FADE}>
                <Row {...props} />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      ))}
    </div>
  );
}

interface RowProps {
  /** The widget it opens. */
  id: string;
  icon: ReactNode;
  title: string;
  text: string;
  /** Its main control, which works without opening it. */
  children?: ReactNode;
}

/** A widget that isn't open. A click anywhere but on its control opens it, and closes the one that was. */
export function WidgetRow({ id, icon, title, text, children }: RowProps) {
  const setWidget = useUiStore((s) => s.setWidget);
  return (
    <div className="widget-row">
      <button
        type="button"
        className="widget-row-open"
        aria-expanded={false}
        aria-label={`Open ${[title, text].filter(Boolean).join(", ")}`}
        onClick={(e) => {
          e.stopPropagation();
          // This button goes away: the next key must still reach the notch.
          e.currentTarget.closest<HTMLElement>(".notch-pill")?.focus();
          setWidget(id);
        }}
      />
      <span className="flex w-7 shrink-0 justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] tabular-nums text-notch-muted">
        <span className="font-semibold text-notch-fg">{title}</span>
        {text && ` · ${text}`}
      </span>
      {children}
      <ChevronIcon size={14} className="shrink-0 text-notch-muted" />
    </div>
  );
}
