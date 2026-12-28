import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  appError,
  getAutostart,
  hideNotch,
  listDisplays,
  openReleaseNotes,
  quitApp,
  setAutostart,
  type DisplayInfo,
  type HotkeyAction,
} from "../../services/windowService";
import { FEATURES } from "../../features";
import type { FeatureRow, FeatureTab } from "../../features/types";
import { useUiStore, type NotchStyle, type SettingsTab } from "../../stores/uiStore";
import { showsUpdateRow, useUpdateStore, type UpdateStore } from "../../stores/updateStore";
import { markWhatsNewSeen, useWhatsNewVersion } from "../../hooks/useWhatsNew";
import { usePlayerRows, type PlayerRow } from "../../hooks/usePlayers";
import { useSystemStatusStore } from "../../stores/systemStatusStore";
import type { DndMode } from "../../utils/dnd";
import { ACCENTS, swatchColor, THEMES, type Accent, type Theme } from "../../utils/theme";
import { CheckIcon, CloseIcon } from "./icons";
import { BEHAVIOUR_ROWS, MAX_ALERT_ROWS, MAX_BEHAVIOUR_ROWS, MAX_PLAYER_ROWS } from "./layout";
import {
  bindingText,
  boundElsewhere,
  comboFromEvent,
  DEFAULT_BINDINGS,
  isDefault,
  keyCaps,
  SHORTCUT_ACTIONS,
} from "../../utils/shortcuts";

const TABS: Array<[SettingsTab, string]> = [
  ["general", "General"],
  ["behaviour", "Behaviour"],
  ["players", "Players"],
  ["alerts", "Alerts"],
  ["shortcuts", "Shortcuts"],
];

/**
 * Settings in sections, one tab at a time: the tabs and a small close button
 * share the header (the button stays small so the five tabs have room), and
 * each section is made of grouped cards. The pill keeps one size for every tab.
 */
export function SettingsView() {
  const tab = useUiStore((s) => s.settingsTab);
  const setTab = useUiStore((s) => s.setSettingsTab);
  const setView = useUiStore((s) => s.setView);

  return (
    <div className="flex h-full w-full flex-col px-4 pb-4 pt-4 text-[13px]" onClick={(e) => e.stopPropagation()}>
      <div className="mb-3 flex items-center gap-2">
        <div className="settings-tabs" role="tablist" aria-label="Settings">
          {TABS.map(([id, text]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`settings-tab-${id}`}
              aria-selected={tab === id}
              aria-controls="settings-panel"
              onClick={() => setTab(id)}
            >
              {text}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="settings-close"
          aria-label="Close settings"
          title="Close (Esc)"
          onClick={() => setView("expanded")}
        >
          <CloseIcon size={14} />
        </button>
      </div>

      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={tab}
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={`settings-tab-${tab}`}
          className="flex flex-1 flex-col"
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={{ duration: 0.16, ease: "easeOut" }}
        >
          {tab === "general" ? (
            <GeneralSection />
          ) : tab === "behaviour" ? (
            <BehaviourSection />
          ) : tab === "players" ? (
            <PlayersSection />
          ) : tab === "alerts" ? (
            <AlertsSection />
          ) : (
            <ShortcutsSection />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function GeneralSection() {
  const settings = useUiStore((s) => s.settings);
  const update = useUiStore((s) => s.updateSettings);
  const [autostart, setAutostartState] = useState<boolean | null>(null);
  const version = useUpdateStore((s) => s.currentVersion);
  const loadVersion = useUpdateStore((s) => s.loadVersion);
  const checkOnOpen = useUpdateStore((s) => s.checkOnOpen);
  const autoCheck = settings.checkForUpdates;

  useEffect(() => loadVersion(), [loadVersion]);
  // The first time Settings opens, look for a new release quietly: the Updates
  // row appears only if there is one. Off along with automatic checks.
  useEffect(() => {
    if (autoCheck) checkOnOpen();
  }, [autoCheck, checkOnOpen]);

  useEffect(() => {
    getAutostart().then(setAutostartState, () => setAutostartState(false));
  }, []);

  const toggleAutostart = async (on: boolean) => {
    setAutostartState(on);
    try {
      await setAutostart(on);
    } catch (e) {
      appError(`autostart ${on ? "on" : "off"} failed`, e);
      setAutostartState(!on);
    }
  };

  // Three groups: where the notch sits, how it looks, and the app itself.
  return (
    <>
      <Card>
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
        {/* A notch always touches the top edge, so only the island has a distance. */}
        {settings.style === "island" && (
          <Row label="Distance from top">
            <input
              type="range"
              min={0}
              max={32}
              step={2}
              value={settings.topOffset}
              aria-label="Distance from top"
              className="range"
              onChange={(e) => update({ topOffset: Number(e.target.value) })}
            />
            <span className="w-8 text-right text-[12px] tabular-nums text-notch-muted">{settings.topOffset}px</span>
          </Row>
        )}
      </Card>
      <div className="mt-3">
        <Card>
          <Row label="Theme">
            <Segmented<Theme> value={settings.theme} options={THEMES} onChange={(theme) => update({ theme })} />
          </Row>
          <Row label="Accent" hint={accentHint(settings.accent)}>
            <AccentPicker value={settings.accent} theme={settings.theme} onChange={(accent) => update({ accent })} />
          </Row>
        </Card>
      </div>
      <div className="mt-3">
        <Card>
          <Row label="Launch at startup">
            <Switch
              checked={autostart ?? false}
              disabled={autostart === null}
              onChange={toggleAutostart}
              label="Launch at startup"
            />
          </Row>
          <WhatsNewRow />
          <UpdateRow />
        </Card>
      </div>

      <div className="mt-auto flex items-center gap-4 px-1 pt-2 text-[12px]">
        <span className="mr-auto text-notch-muted opacity-50">{version ? `v${version}` : ""}</span>
        <button type="button" className="text-link" onClick={() => hideNotch()}>
          Hide notch
        </button>
        <button type="button" className="text-link danger" onClick={() => quitApp()}>
          Quit
        </button>
      </div>
    </>
  );
}

function BehaviourSection() {
  const settings = useUiStore((s) => s.settings);
  const update = useUiStore((s) => s.updateSettings);
  // How the notch behaves, what it does to the music, and (about the app) update checks.
  return (
    <>
      <Card maxRows={BEHAVIOUR_ROWS + MAX_BEHAVIOUR_ROWS}>
        <Row label="Expand on hover" hint="Open the player when the pointer rests on the notch">
          <Switch checked={settings.expandOnHover} onChange={(v) => update({ expandOnHover: v })} label="Expand on hover" />
        </Row>
        <Row label="Collapse when pointer leaves" hint="Close the player shortly after the pointer moves away">
          <Switch checked={settings.autoCollapse} onChange={(v) => update({ autoCollapse: v })} label="Collapse when pointer leaves" />
        </Row>
        <Row label="Hide when nothing is playing" hint="After 30 s paused, or when no player is open">
          <Switch checked={settings.hideWhenIdle} onChange={(v) => update({ hideWhenIdle: v })} label="Hide when nothing is playing" />
        </Row>
        <Row label="Hide over maximised windows" hint="Rest the pointer at the top of the screen to see it">
          <Switch checked={settings.hideOverWindows} onChange={(v) => update({ hideOverWindows: v })} label="Hide over maximised windows" />
        </Row>
        <FeatureRows tab="behaviour" />
      </Card>
      <div className="mt-3">
        <Card>
          <Row label="Pause when headphones disconnect" hint="Instead of playing on through the speakers">
            <Switch
              checked={settings.pauseOnDisconnect}
              onChange={(v) => update({ pauseOnDisconnect: v })}
              label="Pause when headphones disconnect"
            />
          </Row>
          <Row label="Pause during calls" hint="While an app uses the microphone; plays on afterwards">
            <Switch checked={settings.pauseDuringCalls} onChange={(v) => update({ pauseDuringCalls: v })} label="Pause during calls" />
          </Row>
        </Card>
      </div>
      <div className="mt-3">
        <Card>
          <Row label="Check for updates automatically" hint="At startup, every 6 hours and when Settings opens">
            <Switch
              checked={settings.checkForUpdates}
              onChange={(v) => update({ checkForUpdates: v })}
              label="Check for updates automatically"
            />
          </Row>
        </Card>
      </div>
    </>
  );
}

/** What a player's row says under its name. */
export function playerHint(p: PlayerRow): string {
  if (p.ignored) return p.open ? "Open, hidden from the notch" : "Hidden from the notch";
  if (p.playing) return "Playing now";
  return p.open ? "Open" : "Not open";
}

/**
 * Every player that is open or has played before, each with a switch to leave it
 * out of the notch entirely (it is then never shown, followed or controlled).
 */
function PlayersSection() {
  const rows = usePlayerRows();
  const settings = useUiStore((s) => s.settings);
  const update = useUiStore((s) => s.updateSettings);

  const setShown = (name: string, shown: boolean) => {
    const rest = settings.ignoredPlayers.filter((n) => n !== name);
    update({ ignoredPlayers: shown ? rest : [...rest, name] });
  };
  const forget = (name: string) =>
    update({
      knownPlayers: settings.knownPlayers.filter((n) => n !== name),
      ignoredPlayers: settings.ignoredPlayers.filter((n) => n !== name),
    });

  return (
    <>
      <Card>
        <Row label="Lyrics" hint="From lrclib.net (sends the song's name)">
          <Switch checked={settings.lyrics} onChange={(v) => update({ lyrics: v })} label="Lyrics" />
        </Row>
        <Row label="Lyrics in the collapsed notch" hint="The line being sung, in place of the title" dim={!settings.lyrics}>
          <Switch
            checked={settings.lyricsInPill}
            disabled={!settings.lyrics}
            onChange={(v) => update({ lyricsInPill: v })}
            label="Lyrics in the collapsed notch"
          />
        </Row>
      </Card>
      <div className="mt-3">
        {rows.length === 0 ? (
          <Card>
            <Row label="No players yet" hint="Apps appear here once they play something">
              <span />
            </Row>
          </Card>
        ) : (
          <PlayerList rows={rows} setShown={setShown} forget={forget} />
        )}
      </div>
    </>
  );
}

/** One row per player; past MAX_PLAYER_ROWS the list scrolls. */
function PlayerList({
  rows,
  setShown,
  forget,
}: {
  rows: PlayerRow[];
  setShown(name: string, shown: boolean): void;
  forget(name: string): void;
}) {
  return (
    <Card maxRows={MAX_PLAYER_ROWS}>
      {rows.map((p) => (
        <Row key={p.name} label={p.name} hint={playerHint(p)}>
          {!p.open && (
            <button type="button" className="text-link" aria-label={`Forget ${p.name}`} onClick={() => forget(p.name)}>
              Forget
            </button>
          )}
          <Switch checked={!p.ignored} onChange={(v) => setShown(p.name, v)} label={`Show ${p.name} in the notch`} />
        </Row>
      ))}
    </Card>
  );
}

/** The switches of the features in this tab. */
function FeatureRows({ tab }: { tab: FeatureTab }) {
  return FEATURES.map(({ id, row }) => row?.tab === tab && <FeatureSwitch key={id} row={row} />);
}

function FeatureSwitch({ row }: { row: FeatureRow }) {
  const checked = useUiStore((s) => s.settings[row.setting]);
  const update = useUiStore((s) => s.updateSettings);
  const shown = row.useShown?.() ?? true;
  if (!shown) return null;
  return (
    <Row label={row.label} hint={row.hint}>
      <Switch checked={checked} onChange={(v) => update({ [row.setting]: v })} label={row.switchLabel} />
    </Row>
  );
}

function AlertsSection() {
  const settings = useUiStore((s) => s.settings);
  const update = useUiStore((s) => s.updateSettings);
  const windowsDnd = useSystemStatusStore((s) => s.windowsDnd);
  const active = useSystemStatusStore((s) => s.dndActive);
  return (
    <>
    <Card maxRows={MAX_ALERT_ROWS - Number(settings.dndMode === "scheduled")}>
      <Row label="New song" hint="Briefly show the song when the track changes">
        <Switch
          checked={settings.peekOnTrackChange}
          onChange={(v) => update({ peekOnTrackChange: v })}
          label="Show song when the track changes"
        />
      </Row>
      <FeatureRows tab="alerts" />
    </Card>
    <div className="mt-3">
      <Card>
        <Row label="Do Not Disturb" hint={dndHint(settings.dndMode, windowsDnd, active)} warn={settings.dndMode === "windows" && windowsDnd === null}>
          <Segmented<DndMode>
            value={settings.dndMode}
            options={[
              ["off", "Off"],
              ["windows", "Windows"],
              ["scheduled", "Hours"],
            ]}
            onChange={(dndMode) => update({ dndMode })}
          />
        </Row>
        {settings.dndMode === "scheduled" && (
          <Row label="Quiet hours" hint="Every day">
            <input
              type="time"
              className="time-input"
              aria-label="Quiet hours start"
              value={settings.dndStart}
              step={300}
              onChange={(e) => e.target.value && update({ dndStart: e.target.value })}
            />
            <span className="text-notch-muted">to</span>
            <input
              type="time"
              className="time-input"
              aria-label="Quiet hours end"
              value={settings.dndEnd}
              step={300}
              onChange={(e) => e.target.value && update({ dndEnd: e.target.value })}
            />
          </Row>
        )}
      </Card>
    </div>
    </>
  );
}

/**
 * What the Do Not Disturb row says under its name. Short: the three-way switch
 * leaves little room. (Low-battery warnings always show; see the README.)
 */
export function dndHint(mode: DndMode, windowsDnd: boolean | null, active: boolean): string {
  if (mode === "windows" && windowsDnd === null) return "Not readable on this PC";
  if (active) return "On now · pop-ups paused";
  if (mode === "windows") return "Follows Windows";
  if (mode === "scheduled") return "Off until quiet hours";
  return "Pause the notch's pop-ups";
}

/** What the Updates row says (it only shows while there is an update to install). */
export function updateHint(s: Pick<UpdateStore, "status" | "version" | "portable" | "progress" | "error">): string {
  switch (s.status) {
    case "downloading":
      return s.progress === null ? "Downloading…" : `Downloading… ${Math.round(s.progress * 100)}%`;
    case "installing":
      return "Installing. Top Notch will restart";
    default:
      return s.error ?? `Version ${s.version} is ready to ${s.portable ? "download" : "install"}`;
  }
}

/**
 * After an update: "Updated to v1.4.0 · What's new". Counts as seen when
 * Settings closes (see useWhatsNew) or the link is clicked, so it shows once.
 */
function WhatsNewRow() {
  const version = useWhatsNewVersion();
  if (version === null) return null;
  return (
    <Row label={`Updated to v${version}`} hint="See what changed in this version">
      <button
        type="button"
        className="value-button"
        onClick={() => {
          void openReleaseNotes(version).catch((e) => appError("open release notes failed", e));
          markWhatsNewSeen();
        }}
      >
        What’s new
      </button>
    </Row>
  );
}

/** Only while a new version is on offer, downloading or installing. */
function UpdateRow() {
  const state = useUpdateStore();
  if (!showsUpdateRow(state.status)) return null;
  return (
    <Row label="Update available" hint={updateHint(state)} warn={state.error !== null}>
      {state.status === "available" ? (
        <button type="button" className="update-button" onClick={() => void state.install()}>
          {state.portable ? "Download" : "Update"}
        </button>
      ) : state.status === "downloading" && state.progress !== null ? (
        <span className="update-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${state.progress})` }} />
        </span>
      ) : (
        <span className="spinner" aria-hidden="true" />
      )}
    </Row>
  );
}

/** Whether another app already uses this binding (Rust reports them as written). */
export function shortcutInUse(binding: string, inUse: string[]): boolean {
  return binding !== "" && inUse.includes(binding);
}

/**
 * Every action with its shortcut. Click a shortcut, then press the new keys:
 * Ctrl, Alt or Win with a key. Esc cancels, Backspace clears it.
 */
function ShortcutsSection() {
  const enabled = useUiStore((s) => s.settings.globalHotkeys);
  const bindings = useUiStore((s) => s.settings.shortcuts);
  const update = useUiStore((s) => s.updateSettings);
  const inUse = useUiStore((s) => s.hotkeysInUse);
  const customized = !isDefault(bindings);
  return (
    <Card>
      <Row label="Keyboard shortcuts" hint="From any app · click one to change it">
        {customized && (
          <button type="button" className="text-link" onClick={() => update({ shortcuts: DEFAULT_BINDINGS })}>
            Reset
          </button>
        )}
        <Switch checked={enabled} onChange={(v) => update({ globalHotkeys: v })} label="Keyboard shortcuts" />
      </Row>
      {SHORTCUT_ACTIONS.map(({ action, label }) => {
        const taken = enabled && shortcutInUse(bindings[action], inUse);
        return (
          <Row key={action} label={label} hint={taken ? "In use by another app" : undefined} warn={taken} dim={!enabled}>
            <ShortcutButton action={action} label={label} disabled={!enabled} />
          </Row>
        );
      })}
    </Card>
  );
}

/** Shows a shortcut as key caps; click to record a new one. */
function ShortcutButton({ action, label, disabled }: { action: HotkeyAction; label: string; disabled: boolean }) {
  const bindings = useUiStore((s) => s.settings.shortcuts);
  const update = useUiStore((s) => s.updateSettings);
  const setRecordingShortcut = useUiStore((s) => s.setRecordingShortcut);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const binding = bindings[action];

  // Pauses the global shortcuts while recording (so pressing one doesn't run it).
  useEffect(() => {
    if (!recording) return;
    setRecordingShortcut(true);
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRecording(false);
      if ((e.key === "Backspace" || e.key === "Delete") && !e.ctrlKey && !e.altKey && !e.metaKey) {
        update({ shortcuts: { ...useUiStore.getState().settings.shortcuts, [action]: "" } });
        return setRecording(false);
      }
      const combo = comboFromEvent(e);
      if (combo === "wait") return;
      if (combo === "invalid") return setMessage("Use Ctrl, Alt or Win with a key");
      const current = useUiStore.getState().settings.shortcuts;
      const other = boundElsewhere(current, action, combo);
      if (other) return setMessage(`Already used for ${SHORTCUT_ACTIONS.find((a) => a.action === other)?.label.toLowerCase()}`);
      update({ shortcuts: { ...current, [action]: combo } });
      setRecording(false);
    };
    // Capture, so the notch's own keys (Esc collapses, Space plays) don't run.
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      setRecordingShortcut(false);
      setMessage(null);
    };
  }, [recording, action, update, setRecordingShortcut]);

  const caps = keyCaps(binding);
  return (
    <button
      type="button"
      className="shortcut-button"
      data-recording={recording}
      disabled={disabled}
      aria-label={recording ? `${label}: press the new shortcut, Escape to cancel` : `${label}: ${bindingText(binding)}. Click to change`}
      title={recording ? "Esc cancels · Backspace clears" : "Click to change"}
      onClick={() => setRecording((r) => !r)}
      onBlur={() => setRecording(false)}
    >
      {recording ? (
        <span className="shortcut-prompt">{message ?? "Press keys…"}</span>
      ) : caps.length === 0 ? (
        <span className="shortcut-prompt">Not set</span>
      ) : (
        caps.map((k, i) => (
          <kbd key={i} className="kbd">
            {k}
          </kbd>
        ))
      )}
    </button>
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
    listDisplays().then(setDisplays, (e) => appError("list_displays failed", e));
  }, []);

  const options = displayOptions(displays, value);
  const index = options.findIndex(([id]) => id === value);
  const next = options[(index + 1) % options.length];
  return (
    <button
      type="button"
      className="value-button"
      aria-label={`Display: ${options[index][1]}. Click for ${next[1]}`}
      title="Click to change"
      onClick={() => onChange(next[0])}
    >
      {options[index][1]}
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2.5 4 5 1.5 7.5 4M2.5 6 5 8.5 7.5 6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** A group of rows on a slightly raised background, separated by hairlines. */
/** With `maxRows`, more rows than that scroll inside the card. */
function Card({ maxRows, children }: { maxRows?: number; children: ReactNode }) {
  if (maxRows === undefined) return <div className="settings-card">{children}</div>;
  return (
    <div className="settings-card settings-card--scroll" style={{ "--max-rows": maxRows } as CSSProperties}>
      {children}
    </div>
  );
}

function Row({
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

/** The chosen accent's name, under the Accent label (the swatches fill the right side). */
export function accentHint(accent: Accent): string {
  return ACCENTS.find((x) => x.value === accent)?.label ?? "";
}

/**
 * Accent swatches. Artwork shows the colour taken from the song playing now;
 * None is the theme's own colour.
 */
function AccentPicker({ value, theme, onChange }: { value: Accent; theme: Theme; onChange(a: Accent): void }) {
  const artworkHue = useUiStore((s) => s.artworkHue);
  return (
    <div className="accent-picker" role="radiogroup" aria-label="Accent">
      {ACCENTS.map(({ value: a, label }) => (
        <button
          key={a}
          type="button"
          role="radio"
          aria-checked={value === a}
          aria-label={label}
          title={label}
          className="accent-swatch"
          data-accent={a}
          style={{ background: swatchColor(a, theme, artworkHue) }}
          onClick={() => onChange(a)}
        >
          {value === a && <CheckIcon size={10} />}
        </button>
      ))}
    </div>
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
