import { useEffect } from "react";
import { getMediaBackend } from "../services/mediaService";
import { appError } from "../services/windowService";
import { useMediaStore } from "../stores/mediaStore";
import { useUiStore } from "../stores/uiStore";

/** How many players Settings → Players remembers. */
export const KNOWN_PLAYERS_LIMIT = 12;

/** Open apps move to the front of the remembered list; the oldest drop off. */
export function rememberPlayers(known: string[], open: string[]): string[] {
  const merged = [...open, ...known.filter((k) => !open.includes(k))];
  return merged.slice(0, KNOWN_PLAYERS_LIMIT);
}

export interface PlayerRow {
  name: string;
  open: boolean;
  playing: boolean;
  ignored: boolean;
}

/** Rows for Settings → Players: open apps first, then remembered ones. */
export function playerRows(known: string[], apps: string[], playingApps: string[], ignored: string[]): PlayerRow[] {
  const names = [...apps, ...known.filter((k) => !apps.includes(k))];
  // An ignored app that was forgotten while closed still needs a row to undo it.
  for (const i of ignored) if (!names.includes(i)) names.push(i);
  return names.map((name) => ({
    name,
    open: apps.includes(name),
    playing: playingApps.includes(name),
    ignored: ignored.includes(name),
  }));
}

/** Sends the ignored players to the backend and remembers players as they appear. Mount once at the root. */
export function usePlayers(): void {
  const ignored = useUiStore((s) => s.settings.ignoredPlayers);
  const apps = useMediaStore((s) => s.state.apps);

  useEffect(() => {
    getMediaBackend()
      .then((b) => b.setIgnored(ignored))
      .catch((e) => appError("set ignored players failed", e));
  }, [ignored]);

  useEffect(() => {
    if (apps.length === 0) return;
    const { settings, updateSettings } = useUiStore.getState();
    const next = rememberPlayers(settings.knownPlayers, apps);
    if (next.join("\u0000") !== settings.knownPlayers.join("\u0000")) updateSettings({ knownPlayers: next });
  }, [apps]);
}

/** The rows Settings → Players shows right now. */
export function usePlayerRows(): PlayerRow[] {
  const known = useUiStore((s) => s.settings.knownPlayers);
  const ignored = useUiStore((s) => s.settings.ignoredPlayers);
  const apps = useMediaStore((s) => s.state.apps);
  const sessions = useMediaStore((s) => s.state.sessions);
  const playing = sessions.filter((s) => s.isPlaying).map((s) => s.appName);
  return playerRows(known, apps, playing, ignored);
}
