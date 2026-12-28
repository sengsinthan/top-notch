import { settingValues, type PlayerCommand, type PluginButtonState, type PluginIconState, type PluginPopup, type PluginWidgetState } from "./messages";
import type { Runner, runPlugin } from "./runner";
import type { Permission, PluginInfo } from "./types";

/** What plugins with "media.read" get to see; null while nothing is open. */
export interface PluginMedia {
  title: string;
  artist: string;
  album: string;
  player: string;
  playing: boolean;
}
/** With "battery.read"; null on a PC without a battery. */
export interface PluginBattery {
  percent: number;
  charging: boolean;
}

export interface HostBackend {
  code(id: string): Promise<string>;
  report(id: string, revision: number, running: boolean, failure: string | null): void;
  log(id: string, lines: string[]): void;
  save(id: string, value: unknown): void;
  media(id: string, command: PlayerCommand): void;
  added(plugin: PluginInfo): void;
  removed(id: string): void;
  popup(id: string, popup: PluginPopup): void;
  icon(id: string, icon: PluginIconState | null): void;
  button(id: string, button: PluginButtonState): void;
  widget(id: string, widget: PluginWidgetState): void;
}

interface Run {
  revision: number;
  granted: readonly Permission[];
  settings: string;
  runner: Runner | null;
}

/** Saving and logs are passed on this often at most. */
const FLUSH_MS = 500;

/** Keeps exactly the plugins running that should be, and passes them what they may know. */
export class PluginHost {
  private runs = new Map<string, Run>();
  private known: { media: PluginMedia | null; battery: PluginBattery | null } = { media: null, battery: null };
  /** Saved while running: newer than what the list says. */
  private saved = new Map<string, unknown>();
  private unsaved = new Set<string>();
  private logs = new Map<string, string[]>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(
    private backend: HostBackend,
    private run: typeof runPlugin,
  ) {}

  /** `plugins`: all of them, as they are now. One call at a time. */
  async sync(plugins: PluginInfo[]): Promise<void> {
    const wanted = new Map(plugins.filter((p) => p.enabled && p.manifest && !p.problem).map((p) => [p.id, p]));
    for (const [id, run] of this.runs) if (wanted.get(id)?.revision !== run.revision) this.stop(id);
    // Removed: if it's installed again, it starts with what was kept then.
    for (const id of this.saved.keys()) if (!plugins.some((p) => p.id === id)) this.saved.delete(id);
    for (const p of wanted.values()) {
      const run = this.runs.get(p.id);
      const settings = settingValues(p.manifest!.settings, p.settings);
      if (!run) await this.start(p, settings);
      else if (JSON.stringify(settings) !== run.settings) {
        run.settings = JSON.stringify(settings);
        run.runner?.send("settings", settings);
      }
    }
  }

  private async start(p: PluginInfo, settings: ReturnType<typeof settingValues>): Promise<void> {
    const run: Run = { revision: p.revision, granted: p.granted, settings: JSON.stringify(settings), runner: null };
    this.runs.set(p.id, run);
    const failed = (reason: string) => {
      // It stays in the list, so that it isn't started again until the user asks for it.
      run.runner = null;
      this.flush();
      this.backend.removed(p.id);
      this.backend.report(p.id, p.revision, false, reason);
    };
    let code: string;
    try {
      code = await this.backend.code(p.id);
    } catch (e) {
      return failed(String(e));
    }
    if (this.disposed || this.runs.get(p.id) !== run) return;
    this.backend.added(p);
    const saved = this.saved.has(p.id) ? this.saved.get(p.id) : p.saved;
    run.runner = this.run(code, { settings, saved }, { granted: p.granted, places: p.manifest!.places }, {
      onStarted: () => {
        this.backend.report(p.id, p.revision, true, null);
        if (p.granted.includes("media.read")) run.runner?.send("media", this.known.media);
        if (p.granted.includes("battery.read")) run.runner?.send("battery", this.known.battery);
      },
      onFailed: failed,
      onLog: (line) => this.later(() => this.logs.set(p.id, [...(this.logs.get(p.id) ?? []), line])),
      onMessage: (m) => {
        switch (m.type) {
          case "popup":
            return this.backend.popup(p.id, m.popup);
          case "icon":
            return this.backend.icon(p.id, m.icon);
          case "button":
            return this.backend.button(p.id, m.button);
          case "widget":
            return this.backend.widget(p.id, m.widget);
          case "media":
            return this.backend.media(p.id, m.command);
          case "save":
            this.saved.set(p.id, m.value);
            return this.later(() => this.unsaved.add(p.id));
        }
      },
    });
  }

  private stop(id: string): void {
    this.flush();
    this.runs.get(id)?.runner?.stop();
    this.runs.delete(id);
    this.backend.removed(id);
  }

  private later(note: () => void): void {
    note();
    this.timer ??= setTimeout(() => this.flush(), FLUSH_MS);
  }

  private flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const id of this.unsaved) this.backend.save(id, this.saved.get(id));
    for (const [id, lines] of this.logs) this.backend.log(id, lines);
    this.unsaved.clear();
    this.logs.clear();
  }

  /** Something plugins may know has changed; only those with the permission are told. */
  tell(what: "media", value: PluginMedia | null): void;
  tell(what: "battery", value: PluginBattery | null): void;
  tell(what: "media" | "battery", value: PluginMedia | PluginBattery | null): void {
    if (JSON.stringify(value) === JSON.stringify(this.known[what])) return;
    Object.assign(this.known, { [what]: value });
    for (const run of this.runs.values()) if (run.granted.includes(`${what}.read`)) run.runner?.send(what, value);
  }

  /** Whether any running plugin gets this. */
  wants(permission: Permission): boolean {
    return [...this.runs.values()].some((r) => r.runner && r.granted.includes(permission));
  }

  /** The user clicked its button. */
  press(id: string): void {
    this.runs.get(id)?.runner?.send("button");
  }

  /** The user clicked one of its widget's controls. */
  control(id: string, control: string): void {
    this.runs.get(id)?.runner?.send("control", control);
  }

  dispose(): void {
    this.disposed = true;
    for (const id of [...this.runs.keys()]) this.stop(id);
  }
}
