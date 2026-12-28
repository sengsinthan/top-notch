// What sandbox.test.mjs runs in the app's page.
import { runPlugin } from "/src/plugins/runner.ts";

/** Longer than any of this should take: then what happened until now is what is checked. */
const GIVE_UP_MS = 45_000;

async function until(condition) {
  const start = Date.now();
  while (!condition() && Date.now() - start < GIVE_UP_MS) await new Promise((ok) => setTimeout(ok, 50));
}

/**
 * Runs plugins side by side until `stops` of them have been stopped. Then the others are sent a
 * click, and get to run until each has logged "done". Returns what each did, in order.
 */
async function runPlugins(codes, stops) {
  let stopped = 0;
  const plugins = codes.map((code) => {
    const did = [];
    const { send, stop } = runPlugin(code, { settings: {}, saved: null }, { granted: [], places: ["button"] }, {
      onStarted: () => did.push("started"),
      onLog: (line) => did.push(line),
      onMessage: (m) => did.push(m.type),
      onFailed: (reason) => did.push(`stopped: ${reason}`) && stopped++,
    });
    return { did, send, stop, over: () => did.includes("done") || did.at(-1)?.startsWith("stopped") };
  });
  await until(() => stopped >= stops);
  plugins.forEach((p) => p.send("button"));
  await until(() => plugins.every((p) => p.over()));
  plugins.forEach((p) => p.stop());
  return { did: plugins.map((p) => p.did), framesLeft: document.querySelectorAll("iframe").length };
}

/** The same code in plain workers, outside the sandbox. */
async function runFreely(codes) {
  const did = codes.map((code) => {
    const lines = [];
    const worker = new Worker(URL.createObjectURL(new Blob([`const topNotch = { log: (line) => postMessage(line) };\n${code}`])));
    worker.onmessage = (e) => lines.push(e.data);
    return lines;
  });
  await until(() => did.every((lines) => lines.includes("done")));
  return did;
}

Object.assign(window, { runPlugins, runFreely });
