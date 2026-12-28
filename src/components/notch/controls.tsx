import type { CSSProperties, ReactNode } from "react";

/** With `maxRows`, more rows than that scroll inside the card. */
export function Card({ maxRows, children }: { maxRows?: number; children: ReactNode }) {
  if (maxRows === undefined) return <div className="settings-card">{children}</div>;
  return (
    <div className="settings-card settings-card--scroll" style={{ "--max-rows": maxRows } as CSSProperties}>
      {children}
    </div>
  );
}

export function Row({
  label,
  hint,
  warn,
  dim,
  children,
}: {
  label: string;
  /** A second, smaller line under the label. */
  hint?: string;
  /** Shows the hint as a warning. */
  warn?: boolean;
  /** Greyed out (e.g. a setting that is switched off); its control disables itself. */
  dim?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="settings-row" style={{ opacity: dim ? 0.4 : 1 }}>
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{label}</span>
        {hint && <span className={`settings-hint ${warn ? "settings-hint--warn" : ""}`}>{hint}</span>}
      </span>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange(v: boolean): void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch-knob" />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<[T, string]>;
  onChange(v: T): void;
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}
