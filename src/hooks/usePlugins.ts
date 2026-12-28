import { useEffect } from "react";
import { PluginHost } from "../plugins/host";
import { runPlugin } from "../plugins/runner";
import {
  getPluginCode,
  getPlugins,
  logPlugin,
  onPluginProgram,
  onPluginsChanged,
  pluginMedia,
  reportPlugin,
  savePlugin,
  sendPluginProgram,
  startPluginProgram,
} from "../services/pluginService";
import { appError, getSystemStatus, onBattery } from "../services/windowService";
import type { MediaState } from "../types/media";
import { useMediaStore } from "../stores/mediaStore";
import { activePlugin, usePluginStore } from "../stores/pluginStore";
import { useSystemStatusStore } from "../stores/systemStatusStore";

/** Windows only announces some battery levels, so the level is read this often while a plugin wants it. */
const BATTERY_MS = 60_000;

let host: PluginHost | null = null;

/** The user clicked a plugin's button. */
export const pressPlugin = (id: string) => host?.press(id);
/** The user clicked a control of its widget. */
export const pressControl = (id: string, control: string) => host?.control(id, control);

/** For whatever shows a plugin's widget: tells the plugin that it can be seen. */
export function useWidgetSeen(id: string): void {
  useEffect(() => {
    host?.widgetSeen(id, true);
    return () => host?.widgetSeen(id, false);
  }, [id]);
}

function mediaOf({ sessionId, track, appName, status }: MediaState) {
  if (sessionId === null || !track) return null;
  return { title: track.title, artist: track.artist, album: track.album, player: appName ?? "", playing: status === "playing" };
}

/** Runs the plugins that are switched on. Mount once at the root. */
export function usePlugins(): void {
  useEffect(() => {
    const { add, patch, remove, show } = usePluginStore.getState();
    const h = new PluginHost(
      {
        code: getPluginCode,
        report: reportPlugin,
        log: logPlugin,
        save: savePlugin,
        media: pluginMedia,
        added: ({ id, manifest }) => manifest && add(activePlugin(id, manifest)),
        removed: remove,
        popup: (id, popup) => {
          if (!useSystemStatusStore.getState().dndActive) show(id, popup);
        },
        icon: (id, icon) => patch(id, { icon }),
        button: (id, button) => patch(id, { button }),
        widget: (id, widget) => patch(id, { widget }),
        startProgram: startPluginProgram,
        sendProgram: sendPluginProgram,
      },
      runPlugin,
    );
    host = h;

    const readBattery = () => {
      if (!h.wants("battery.read")) return;
      getSystemStatus().then(
        ({ battery: b }) => h.tell("battery", b && { percent: b.percent, charging: b.pluggedIn }),
        (e) => appError("system_status failed", e),
      );
    };

    // One at a time; a change meanwhile means another look afterwards.
    let busy = false;
    let again = false;
    const refresh = async () => {
      again = true;
      if (busy) return;
      busy = true;
      while (again) {
        again = false;
        try {
          await h.sync((await getPlugins()).plugins);
        } catch (e) {
          appError("plugins failed", e);
        }
      }
      busy = false;
      readBattery();
    };

    h.tell("media", mediaOf(useMediaStore.getState().state));
    const offMedia = useMediaStore.subscribe((s) => h.tell("media", mediaOf(s.state)));
    const offChanged = onPluginsChanged(refresh);
    const offProgram = onPluginProgram((e) => ("message" in e ? h.fromProgram(e.id, e.revision, e.message) : h.programEnded(e.id, e.revision, e.ended)));
    const offBattery = onBattery(readBattery);
    const timer = window.setInterval(readBattery, BATTERY_MS);
    Promise.all([offChanged, offProgram]).then(refresh);
    return () => {
      offMedia();
      offChanged.then((f) => f());
      offProgram.then((f) => f());
      offBattery.then((f) => f());
      window.clearInterval(timer);
      h.dispose();
      if (host === h) host = null;
    };
  }, []);
}
