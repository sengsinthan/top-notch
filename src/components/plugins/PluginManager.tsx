import { useSavedTheme } from "../../hooks/useSavedSettings";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { settingValues } from "../../plugins/messages";
import { PERMISSIONS, type Permission, type PluginInfo, type PluginList, type PluginSetting, type Preview, type SettingValue } from "../../plugins/types";
import {
  getPlugins,
  installPlugin,
  onPluginsChanged,
  onPluginStatus,
  openPluginFolder,
  pickPlugin,
  restartPlugin,
  setDeveloperMode,
  setPluginEnabled,
  setPluginPermission,
  setPluginSettings,
  uninstallPlugin,
} from "../../services/pluginService";
import { grouped } from "../../utils/grouped";
import { Card, Row, Segmented, Switch } from "../notch/controls";
import { PluginIcon } from "../notch/icons";
import { Arrange } from "./Arrange";
import "../../styles/plugins.css";

type Tab = "plugins" | "arrange" | "developer";
/** A plugin may write to its log 100 times a second, and each time the whole list is read again. */
const STATUS_MS = 250;
const NO_PLUGINS: PluginInfo[] = [];
/** Runs something that can fail, and shows why at the top. */
type Try = (action: () => Promise<unknown>) => Promise<void>;

/** The Customise window: install, switch, set up and remove plugins, arrange the notch, and develop your own plugins. */
export default function PluginManager() {
  const theme = useSavedTheme();
  const [list, setList] = useState<PluginList | null>(null);
  const [tab, setTab] = useState<Tab>("plugins");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [picking, setPicking] = useState(false);

  const attempt: Try = useCallback(async (action) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    // The answers can overtake each other: only the last question counts.
    let asked = 0;
    const refresh = () => {
      const mine = ++asked;
      getPlugins().then((l) => mine === asked && setList(l), (e) => setError(String(e)));
    };
    const status = grouped(STATUS_MS, refresh);
    const offs = [onPluginsChanged(refresh), onPluginStatus(status.call)];
    Promise.all(offs).then(refresh);
    return () => {
      asked = -1;
      status.stop();
      offs.forEach((off) => off.then((f) => f()));
    };
  }, []);

  const pick = (kind: "file" | "folder" | "dev") =>
    attempt(async () => {
      setPicking(true);
      try {
        const picked = await pickPlugin(kind);
        if (picked) setPreview(picked);
      } finally {
        setPicking(false);
      }
    });

  const plugins = list?.plugins.filter((p) => p.dev === (tab === "developer")) ?? [];
  return (
    <main className="notch-root plugins-window" data-theme={theme}>
      <header className="flex items-center gap-3">
        <h1 className="mr-auto text-[17px] font-semibold">Customise</h1>
        <Segmented<Tab> value={tab} options={[["plugins", "Plugins"], ["arrange", "Arrange"], ["developer", "Developer"]]} onChange={setTab} />
      </header>

      {error && (
        <div className="plugin-note plugin-note--warn" role="alert">
          {error}
        </div>
      )}

      {tab === "arrange" ? (
        <Arrange plugins={list?.plugins ?? NO_PLUGINS} />
      ) : preview ? (
        <Confirm
          preview={preview}
          onCancel={() => setPreview(null)}
          onInstall={() =>
            attempt(async () => {
              await installPlugin().finally(() => setPreview(null));
              setTab(preview.dev ? "developer" : "plugins");
            })
          }
        />
      ) : (
        <>
          {tab === "plugins" ? (
            <div className="flex gap-2">
              <Button disabled={picking} onClick={() => pick("file")}>Install from file…</Button>
              <Button disabled={picking} onClick={() => pick("folder")}>Install from folder…</Button>
            </div>
          ) : (
            <>
              <Card>
                <Row label="Developer mode" hint="Run plugins straight from a folder while you write them">
                  <Switch checked={list?.developer ?? false} label="Developer mode" onChange={(on) => attempt(() => setDeveloperMode(on))} />
                </Row>
              </Card>
              {list?.developer && (
                <div>
                  <Button disabled={picking} onClick={() => pick("dev")}>Load a folder…</Button>
                </div>
              )}
            </>
          )}
          {plugins.map((p) => (
            <PluginCard key={p.id} plugin={p} attempt={attempt} />
          ))}
          {list && plugins.length === 0 && (tab === "plugins" || list.developer) && (
            <p className="plugin-empty">{tab === "plugins" ? "No plugins yet. A plugin is a zip file, or a folder with plugin.json and main.js." : "Nothing loaded. The guide and a template are in the sdk folder of Top Notch's source code."}</p>
          )}
        </>
      )}
    </main>
  );
}

function Button({ danger, disabled, onClick, children }: { danger?: boolean; disabled?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" className={`plugin-button ${danger ? "plugin-button--danger" : ""}`} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

/** What it is and what it may do, before anything of it runs. */
function Confirm({ preview: { manifest: m, dev, replaces, authorBefore, added }, onInstall, onCancel }: { preview: Preview; onInstall(): void; onCancel(): void }) {
  return (
    <section className="settings-card plugin-card" aria-label={`Install ${m.name}`}>
      <Title icon={m.icon} name={m.name} detail={`${replaces && !dev ? `${replaces} → ` : ""}${m.version} · ${m.author}`} />
      <p>{m.description}</p>
      {authorBefore && (
        <p className="plugin-note plugin-note--warn" role="note">
          This one is by {m.author}, but the one you {replaces ? "have" : "had"} is by {authorBefore}. It would take over its settings and saved data. If you didn't expect that, cancel.
        </p>
      )}
      <h2>{m.permissions.length ? "It will be able to" : "It asks for no permissions"}</h2>
      {m.permissions.length > 0 && (
        <ul>
          {m.permissions.map((p) => (
            <li key={p} className={p === "program" ? "plugin-warn" : undefined}>
              {PERMISSIONS[p]}
              {added.includes(p) && <strong> (new)</strong>}
            </li>
          ))}
        </ul>
      )}
      <p className="plugin-dim">
        {dev
          ? "It runs from your folder, which stays as it is."
          : `Top Notch doesn't check who made a plugin. ${m.program ? "Only install this one if you trust its maker." : "It has no access to your files or the internet."}`}
      </p>
      <div className="flex gap-2">
        <Button onClick={onInstall}>{dev ? "Load" : replaces ? "Update" : "Install"}</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </section>
  );
}

function Title({ icon, name, detail, children }: { icon: string | null; name: string; detail: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="plugin-icon">
        <PluginIcon path={icon} size={20} />
      </span>
      <span className="mr-auto min-w-0">
        <span className="block truncate font-semibold">{name}</span>
        <span className="block truncate text-[12px] text-notch-muted">{detail}</span>
      </span>
      {children}
    </div>
  );
}

/** Installed, switched on and running are three things: this says which. */
export function pluginStatus(p: Pick<PluginInfo, "problem" | "enabled" | "failure" | "running">): { text: string; warn: boolean } {
  if (p.problem) return { text: `Can't run: ${p.problem}`, warn: true };
  if (!p.enabled) return { text: "Off", warn: false };
  if (p.failure) return { text: `Stopped: ${p.failure}`, warn: true };
  return { text: p.running ? "Running" : "Starting…", warn: false };
}

function PluginCard({ plugin: p, attempt }: { plugin: PluginInfo; attempt: Try }) {
  const [open, setOpen] = useState(p.dev);
  const [removing, setRemoving] = useState(false);
  const m = p.manifest;
  const name = m?.name ?? p.id;
  const status = pluginStatus(p);
  const remove = (keep: boolean) => attempt(() => uninstallPlugin(p.id, keep));
  // Without the log: it may name songs.
  const details = () => [`${name} (${p.id}) ${m?.version ?? "?"}${p.dev ? ", development" : ""}`, status.text, `Permissions: ${p.granted.join(", ") || "none"}`].join("\n");

  return (
    <section className="settings-card plugin-card" aria-label={name}>
      <Title icon={m?.icon ?? null} name={name} detail={m ? `${m.version} · ${m.author}${p.dev ? " · Development" : ""}` : p.id}>
        <Switch checked={p.enabled} label={`${name} on`} onChange={(on) => attempt(() => setPluginEnabled(p.id, on))} />
      </Title>
      {m && <p>{m.description}</p>}
      <div className="flex items-center gap-3 text-[12px]">
        <span className={`mr-auto ${status.warn ? "plugin-warn" : "text-notch-muted"}`} role="status">
          {status.text}
        </span>
        {(p.dev || p.failure) && (
          <button type="button" className="text-link" onClick={() => attempt(() => restartPlugin(p.id))}>
            {p.dev ? "Restart" : "Try again"}
          </button>
        )}
        <button type="button" className="text-link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Less" : "More"}
        </button>
      </div>

      {open && (
        <>
          {m && m.settings.length > 0 && <PluginSettings key={p.revision} id={p.id} settings={m.settings} saved={p.settings} attempt={attempt} />}
          {m && m.permissions.length > 0 && (
            <div>
              <h2>Permissions</h2>
              <Card>
                {m.permissions.map((perm: Permission) => (
                  <Row key={perm} label={PERMISSIONS[perm]}>
                    <Switch checked={p.granted.includes(perm)} label={PERMISSIONS[perm]} onChange={(on) => attempt(() => setPluginPermission(p.id, perm, on))} />
                  </Row>
                ))}
              </Card>
            </div>
          )}
          {(p.dev || p.log.length > 0) && (
            <div>
              <h2>Log</h2>
              <pre className="plugin-log" tabIndex={0}>{p.log.join("\n") || "Nothing yet"}</pre>
            </div>
          )}
          {removing ? (
            <div className="plugin-note" role="alertdialog" aria-label={`Remove ${name}`}>
              <p>{p.dev ? `Stop using ${name}? Your folder stays as it is.` : `Uninstall ${name}?`} Its settings and saved data can be kept for next time.</p>
              <div className="mt-2 flex gap-2">
                <Button onClick={() => remove(true)}>Keep them</Button>
                <Button danger onClick={() => remove(false)}>Delete them too</Button>
                <Button onClick={() => setRemoving(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-4 text-[12px]">
              <button type="button" className="text-link" onClick={() => attempt(() => openPluginFolder(p.id))}>Open folder</button>
              <button type="button" className="text-link" onClick={() => attempt(() => navigator.clipboard.writeText(details()))}>Copy details</button>
              <button type="button" className="text-link danger" onClick={() => setRemoving(true)}>{p.dev ? "Remove" : "Uninstall"}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** A slider or a text field changes many times in a row: only where it ends up is saved. */
const SAVE_MS = 250;

function PluginSettings({ id, settings, saved, attempt }: { id: string; settings: PluginSetting[]; saved: Record<string, unknown>; attempt: Try }) {
  const [values, setValues] = useState(() => settingValues(settings, saved));
  const pending = useRef<{ timer: number; save(): void } | null>(null);
  // Closed before that: save it now.
  useEffect(
    () => () => {
      window.clearTimeout(pending.current?.timer);
      pending.current?.save();
    },
    [],
  );

  const set = (key: string, value: SettingValue) => {
    const next = { ...values, [key]: value };
    setValues(next);
    window.clearTimeout(pending.current?.timer);
    const save = () => {
      pending.current = null;
      void attempt(() => setPluginSettings(id, next));
    };
    pending.current = { timer: window.setTimeout(save, SAVE_MS), save };
  };

  return (
    <div>
      <h2>Settings</h2>
      <Card>
        {settings.map((s) => (
          <Row key={s.key} label={s.label} hint={s.hint ?? undefined}>
            <Field setting={s} value={values[s.key]} onChange={(v) => set(s.key, v)} />
          </Row>
        ))}
      </Card>
    </div>
  );
}

function Field({ setting: s, value, onChange }: { setting: PluginSetting; value: SettingValue; onChange(v: SettingValue): void }) {
  switch (s.type) {
    case "switch":
      return <Switch checked={value === true} label={s.label} onChange={onChange} />;
    case "number":
      return (
        <>
          <input type="range" className="range" min={s.min} max={s.max} step={s.step} value={Number(value)} aria-label={s.label} onChange={(e) => onChange(Number(e.target.value))} />
          <span className="min-w-8 text-right text-[12px] tabular-nums text-notch-muted">{String(value)}</span>
        </>
      );
    case "text":
      return <input type="text" className="plugin-field" maxLength={200} value={String(value)} aria-label={s.label} onChange={(e) => onChange(e.target.value)} />;
    case "choice":
      return (
        <select className="plugin-field" value={String(value)} aria-label={s.label} onChange={(e) => onChange(e.target.value)}>
          {s.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
  }
}
