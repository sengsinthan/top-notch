import api from "./api.js?raw";
import { readMessage, type PluginMessage, type Rights } from "./messages";
import type { SettingValue } from "./types";

/**
 * Runs one plugin's code, which nobody has checked: in a worker (so it can't
 * freeze the notch, and has no page to touch) inside a sandboxed frame with an
 * origin of its own (so no storage, and nothing shared with other plugins),
 * whose policy allows no network. All it can do is send messages.
 *
 * Each frame gets a process of its own, so that a plugin that uses up its memory
 * ends alone. That is the last of `additionalBrowserArgs` in tauri.conf.json;
 * the others there are what Tauri passes if none are given.
 *
 * tests/sandbox.test.mjs checks all of this.
 */
export interface Runner {
  send(type: "media" | "battery" | "settings" | "button" | "control" | "visible" | "program", value?: unknown): void;
  stop(): void;
}

export interface RunnerEvents {
  onMessage(message: Exclude<PluginMessage, { type: "started" | "pong" | "crash" | "error" | "log" }>): void;
  onStarted(): void;
  onLog(line: string): void;
  /** It has been stopped; `reason` is for the user. */
  onFailed(reason: string): void;
}

/** Long, as it starts with Top Notch: at login, when the PC is busiest. */
const START_MS = 30_000;
const PING_MS = 5000;
/** This many pings without an answer: it is stuck. */
const MAX_MISSED = 3;
const MAX_MESSAGES_PER_SECOND = 100;

const API_LINES = api.split("\n").length;

/** The plugin's code after the API it uses. It gets its settings with it, so that they are there from the first line. */
function source(code: string, init: { settings: Record<string, SettingValue>; saved: unknown }): string {
  return `${api.trimEnd()}(${JSON.stringify(init)});\n${code}`;
}

/** Errors name lines of the file made by `source`; the plugin's author knows `main.js`. */
function inMainJs(text: string): string {
  return text.replace(/blob:\S+?:(\d+)(?=:|\b)/g, (whole, line) => (Number(line) >= API_LINES ? `main.js:${Number(line) - API_LINES + 1}` : whole));
}

export function runPlugin(code: string, init: { settings: Record<string, SettingValue>; saved: unknown }, rights: Rights, events: RunnerEvents): Runner {
  const { port1: port, port2 } = new MessageChannel();
  const frame = document.createElement("iframe");
  let started = false;
  let stopped = false;
  let missed = 0;
  let recent = 0;

  const stop = () => {
    stopped = true;
    window.clearTimeout(startTimer);
    window.clearInterval(pingTimer);
    window.clearInterval(countTimer);
    window.removeEventListener("message", onReady);
    port.close();
    frame.remove(); // ends the worker too
  };
  const failed = (reason: string) => {
    if (stopped) return;
    stop();
    events.onFailed(reason);
  };
  const send = (type: string, value?: unknown) => {
    if (!stopped) port.postMessage(JSON.stringify({ type, value }));
  };

  const onReady = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.data !== "plugin-sandbox-ready") return;
    window.removeEventListener("message", onReady);
    // "*": a sandboxed frame has no origin to name. Only the app's own page is ever loaded in it.
    frame.contentWindow?.postMessage(source(code, init), "*", [port2]);
  };

  port.onmessage = ({ data }) => {
    if (stopped) return;
    if (++recent > MAX_MESSAGES_PER_SECOND) return failed("It sent too many messages");
    const m = readMessage(data, rights);
    if (typeof m === "string") return events.onLog(m);
    switch (m.type) {
      case "started":
        if (started) return;
        started = true;
        window.clearTimeout(startTimer);
        return events.onStarted();
      case "pong":
        missed = 0;
        return;
      case "crash":
        return failed(`${m.text}${m.line >= API_LINES ? ` (main.js line ${m.line - API_LINES + 1})` : ""}`);
      case "log":
        return events.onLog(m.text);
      case "error":
        // After it has started, an error in one place needn't stop the rest.
        return started ? events.onLog(`Error: ${inMainJs(m.text)}`) : failed(inMainJs(m.text));
      default:
        return events.onMessage(m);
    }
  };

  const startTimer = window.setTimeout(() => failed("It didn't start in time"), START_MS);
  const countTimer = window.setInterval(() => (recent = 0), 1000);
  const pingTimer = window.setInterval(() => {
    if (!started) return;
    if (missed++ >= MAX_MISSED) failed("It stopped responding");
    else send("ping");
  }, PING_MS);

  window.addEventListener("message", onReady);
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.style.display = "none";
  frame.src = "/plugin-sandbox.html";
  document.body.append(frame);

  return { send, stop };
}
