import { useEffect, useState, type ReactNode } from "react";
import {
  getAutostart,
  hideNotch,
  listDisplays,
  quitApp,
  setAutostart,
  type DisplayInfo,
} from "../../services/windowService";
import { useUiStore, type NotchStyle } from "../../stores/uiStore";

export function SettingsView() {
  const settings = useUiStore((s) => s.settings);
  const update = useUiStore((s) => s.updateSettings);
  const setView = useUiStore((s) => s.setView);
  const [autostart, setAutostartState] = useState<boolean | null>(null);

  useEffect(() => {
    getAutostart().then(setAutostartState, () => setAutostartState(false));
  }, []);

  const toggleAutostart = async (on: boolean) => {
    setAutostartState(on);
    try {
      await setAutostart(on);
    } catch (e) {
      console.error(e);
      setAutostartState(!on);
    }
  };

  return (
    <div className="flex h-full w-full flex-col px-5 pb-4 pt-4 text-[13px]" onClick={(e) => e.stopPropagation()}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Settings</h2>
        <button type="button" className="pill-button" onClick={() => setView("expanded")}>
          Done
        </button>
      </div>

      <Row label="Style">
        <Segmented<NotchStyle>
          value={settings.style}
          options={[
            ["island", "Island"],
            ["notch", "Notch"],
          ]}
          onChange={(style) => update({ style })}
        />
      </Row>
      <Row label="Display">
        <DisplayPicker value={settings.display} onChange={(display) => update({ display })} />
      </Row>
      <Row label="Distance from top" disabled={settings.style === "notch"}>
        <input
          type="range"
          min={0}
          max={32}
          step={2}
          value={settings.topOffset}
          disabled={settings.style === "notch"}
          aria-label="Distance from top"
          className="range"
          onChange={(e) => update({ topOffset: Number(e.target.value) })}
        />
        <span className="w-8 text-right tabular-nums text-notch-muted">{settings.topOffset}px</span>
      </Row>
      <Row label="Tint with artwork colour">
        <Switch checked={settings.tintFromArtwork} onChange={(v) => update({ tintFromArtwork: v })} label="Tint with artwork colour" />
      </Row>
      <Row label="Collapse when pointer leaves">
        <Switch checked={settings.autoCollapse} onChange={(v) => update({ autoCollapse: v })} label="Collapse when pointer leaves" />
      </Row>
      <Row label="Expand on hover">
        <Switch checked={settings.expandOnHover} onChange={(v) => update({ expandOnHover: v })} label="Expand on hover" />
      </Row>
      <Row label="Show song when the track changes">
        <Switch
          checked={settings.peekOnTrackChange}
          onChange={(v) => update({ peekOnTrackChange: v })}
          label="Show song when the track changes"
        />
      </Row>
      <Row label="Hide when nothing is playing">
        <Switch checked={settings.hideWhenIdle} onChange={(v) => update({ hideWhenIdle: v })} label="Hide when nothing is playing" />
      </Row>
      <Row label="Launch at startup">
        <Switch
          checked={autostart ?? false}
          disabled={autostart === null}
          onChange={toggleAutostart}
          label="Launch at startup"
        />
      </Row>

      <div className="mt-auto flex justify-end gap-2 pt-2">
        <button type="button" className="pill-button" onClick={() => hideNotch()}>
          Hide
        </button>
        <button type="button" className="pill-button danger" onClick={() => quitApp()}>
          Quit
        </button>
      </div>
    </div>
  );
}

/** Options in click order: main display, follow mouse, then the other monitors. */
export function displayOptions(displays: DisplayInfo[], current: string): Array<[string, string]> {
  const options: Array<[string, string]> = [
    ["primary", "Main display"],
    ["cursor", "Follow mouse"],
    ...displays.filter((d) => !d.primary).map((d): [string, string] => [d.id, d.label]),
  ];
  // A chosen monitor that is unplugged: the notch falls back to the main display meanwhile.
  if (!options.some(([id]) => id === current)) options.push([current, "Display not connected"]);
  return options;
}

/** Cycles through the options on click, like the player switcher. */
function DisplayPicker({ value, onChange }: { value: string; onChange(v: string): void }) {
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  useEffect(() => {
    listDisplays().then(setDisplays, (e) => console.error("list_displays failed", e));
  }, []);

  const options = displayOptions(displays, value);
  const index = options.findIndex(([id]) => id === value);
  const next = options[(index + 1) % options.length];
  return (
    <button
      type="button"
      className="pill-button"
      aria-label={`Display: ${options[index][1]}. Click for ${next[1]}`}
      title="Click to change"
      onClick={() => onChange(next[0])}
    >
      {options[index][1]}
    </button>
  );
}

function Row({ label, disabled, children }: { label: string; disabled?: boolean; children: ReactNode }) {
  return (
    <div className="flex h-[30px] items-center justify-between gap-3" style={{ opacity: disabled ? 0.4 : 1 }}>
      <span className="text-notch-fg/90">{label}</span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

function Switch({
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

function Segmented<T extends string>({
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
