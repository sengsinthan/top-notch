// The start of every plugin's worker: defines `topNotch` (described in sdk/top-notch.d.ts).
// It is a convenience, not a guard: a plugin can send any message it likes, so the app
// checks each one (messages.ts, and Rust for what reaches Windows).
((init) => {
  "use strict";
  const send = self.postMessage.bind(self);
  const post = (message) => send(JSON.stringify(message));
  const text = (v) => (v instanceof Error ? (v.stack ?? String(v)) : typeof v === "string" ? v : (JSON.stringify(v) ?? String(v)));
  const fail = (error) => post({ type: "error", text: text(error) });
  const listeners = new Map();
  const latest = new Map();
  const call = (cb, value) => {
    try {
      Promise.resolve(cb(value)).catch(fail);
    } catch (error) {
      fail(error);
    }
  };
  let settings = Object.freeze(init.settings);

  self.addEventListener("message", (e) => {
    const { type, value } = JSON.parse(e.data);
    if (type === "ping") return post({ type: "pong" });
    if (type === "settings") settings = Object.freeze(value);
    else if (type !== "button" && type !== "control" && type !== "program") latest.set(type, value);
    for (const cb of listeners.get(type) ?? []) call(cb, type === "settings" ? settings : value);
  });
  self.addEventListener("error", (e) => {
    e.preventDefault();
    post({ type: "error", text: e.error ? text(e.error) : e.message });
  });
  self.addEventListener("unhandledrejection", (e) => fail(e.reason));

  const topNotch = {
    apiVersion: 1,
    get settings() {
      return settings;
    },
    saved: init.saved,
    on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
      if (latest.has(event)) queueMicrotask(() => call(cb, latest.get(event)));
      return () => listeners.get(event).delete(cb);
    },
    media: (command) => post({ type: "media", command }),
    popup: (popup) => post({ type: "popup", popup }),
    icon: (icon) => post({ type: "icon", icon }),
    button: (button) => post({ type: "button", button }),
    widget: (widget) => post({ type: "widget", widget }),
    save: (value) => post({ type: "save", value }),
    program: (value) => post({ type: "program", value }),
    log: (...args) => post({ type: "log", text: args.map(text).join(" ") }),
  };
  Object.defineProperty(self, "topNotch", { value: Object.freeze(topNotch) });
  // After the plugin's own code has run: an error there comes first.
  setTimeout(() => post({ type: "started" }), 0);
})
