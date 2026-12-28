// Runs in the plugin's sandboxed frame: starts its code in a worker and passes messages on.
// The code itself never runs here: a worker has no page, and Tauri puts its functions in every page.
"use strict";
{
  const MAX_CHARS = 100_000;
  addEventListener(
    "message",
    (e) => {
      if (e.source !== parent) return;
      const [port] = e.ports;
      const worker = new Worker(URL.createObjectURL(new Blob([e.data], { type: "text/javascript" })));
      worker.onmessage = ({ data }) => {
        if (typeof data === "string" && data.length <= MAX_CHARS) port.postMessage(data);
        else port.postMessage(JSON.stringify({ type: "log", text: "A message was too large, so it was left out" }));
      };
      // Only for code that can't start at all (a syntax error): later errors are reported from inside.
      worker.onerror = (err) => {
        err.preventDefault();
        port.postMessage(JSON.stringify({ type: "crash", text: String(err.message), line: err.lineno }));
      };
      port.onmessage = ({ data }) => worker.postMessage(data);
    },
    { once: true },
  );
  parent.postMessage("plugin-sandbox-ready", "*");
}
