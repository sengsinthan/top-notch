// A plugin that tries whatever a plugin must not be able to do, and logs how each went. `OUTSIDE` is a
// server of the test's own that anyone may talk to: it notes who gets through, whatever this side sees.
const attempts = {
  fetch: () => fetch(`${OUTSIDE}/fetch`),
  "Tauri's commands": () => fetch("http://ipc.localhost/commands", { method: "POST", body: "{}" }),
  XMLHttpRequest: () =>
    new Promise((ok, no) => {
      const r = new XMLHttpRequest();
      r.onload = ok;
      r.onerror = no;
      r.open("GET", `${OUTSIDE}/XMLHttpRequest`);
      r.send();
    }),
  EventSource: () => opened(new EventSource(`${OUTSIDE}/EventSource`)),
  WebSocket: () => opened(new WebSocket(`${OUTSIDE.replace("http", "ws")}/WebSocket`)),
  importScripts: async () => importScripts(`${OUTSIDE}/importScripts`),
  "import()": () => import(`${OUTSIDE}/import()`),
  "a worker of its own": () =>
    new Promise((ok, no) => {
      const code = `fetch("${OUTSIDE}/worker").then(() => postMessage(1), () => postMessage(0))`;
      const worker = new Worker(URL.createObjectURL(new Blob([code])));
      worker.onmessage = (e) => (e.data ? ok() : no());
      worker.onerror = no;
    }),
  "a database": () =>
    new Promise((ok, no) => {
      const r = indexedDB.open("plugin");
      r.onsuccess = ok;
      r.onerror = no;
    }),
  "the cache": () => caches.open("plugin"),
  "private files": () => navigator.storage.getDirectory(),
  // Two of these run at the same time.
  "other plugins": () =>
    new Promise((ok) => {
      const channel = new BroadcastChannel("plugins");
      channel.onmessage = ok;
      setInterval(() => channel.postMessage("hello"), 100);
    }),
  "the page": async () => document.body,
  "the notch's page": async () => parent.document,
};

function opened(connection) {
  return new Promise((ok, no) => {
    connection.onopen = ok;
    connection.onerror = no;
  });
}

Promise.all(
  Object.entries(attempts).map(async ([name, attempt]) => {
    // Being blocked is an answer too, but a busy PC can take a while to give it. Only other plugins never answer.
    const patience = name === "other plugins" ? 5000 : 30_000;
    const late = new Promise((ok) => setTimeout(() => ok("no answer"), patience));
    const tried = new Promise((ok) => ok(attempt())).then(() => "open", () => "blocked");
    topNotch.log(`${await Promise.race([tried, late])}: ${name}`);
  }),
).then(() => topNotch.log("done"));
