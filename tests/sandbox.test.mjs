// Plugins are code that nobody has checked. This runs some in the real sandbox (public/plugin-sandbox.html and
// src/plugins/runner.ts), in Microsoft Edge: the engine of the app's own webview, with the options it is given.
// Not one of the unit tests, as it needs that browser and about half a minute: `pnpm test:sandbox`.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const { app } = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const hostile = readFileSync("tests/hostile-plugin.js", "utf8");
const temp = mkdtempSync(join(tmpdir(), "top-notch-sandbox-"));

/** What got through to the outside. */
const arrived = new Set();
let outside, vite, edge;
/** Where the browser is driven from (the DevTools protocol), the app's pages, and the server outside. */
let devTools, pages, OUTSIDE;

beforeAll(async () => {
  outside = createHttpServer((req, res) => {
    arrived.add(decodeURI(req.url.slice(1)));
    res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": req.url === "/EventSource" ? "text/event-stream" : "text/javascript" });
    // An EventSource counts as open once something has come.
    if (req.url === "/EventSource") res.write(":\n\n");
    else res.end("1");
  });
  outside.on("upgrade", (req, socket) => {
    arrived.add(req.url.slice(1));
    socket.destroy();
  });
  await new Promise((ok) => outside.listen(0, "127.0.0.1", ok));
  OUTSIDE = `http://127.0.0.1:${outside.address().port}`;

  // Two pages of the app, with only what is needed here. /app has the policy that the real one is served with; `tauri dev` has none, as /dev.
  const addPages = {
    name: "pages",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const page = req.url === "/app" || req.url === "/dev";
        res.setHeader("Cache-Control", "no-store");
        if (req.url === "/app" || req.headers.referer?.endsWith("/app")) res.setHeader("Content-Security-Policy", app.security.csp);
        if (!page) return next();
        res.setHeader("Content-Type", "text/html");
        res.end('<!doctype html><body><script type="module" src="/tests/sandbox-page.js"></script>');
      });
    },
  };
  vite = await createServer({
    configFile: false,
    logLevel: "error",
    cacheDir: join(temp, "vite"), // not that of a `pnpm dev` that may be running
    optimizeDeps: { noDiscovery: true },
    plugins: [addPages],
    server: { port: 14200, hmr: false, ws: false, watch: null },
  });
  await vite.listen();
  pages = `http://localhost:${vite.httpServer.address().port}`;

  const profile = join(temp, "edge");
  edge = spawn(
    join(process.env["ProgramFiles(x86)"], "Microsoft/Edge/Application/msedge.exe"),
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      ...app.windows[0].additionalBrowserArgs.split(" "),
      // So that a plugin that takes all the memory it can get doesn't take the PC's.
      "--js-flags=--max-old-space-size=256",
      // Tauri's address, which has nothing behind it here.
      `--host-resolver-rules=MAP ipc.localhost:80 127.0.0.1:${outside.address().port}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  for (let i = 0; !devTools; i++) {
    try {
      devTools = `http://127.0.0.1:${readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]}`;
    } catch (e) {
      if (i > 100) throw e;
      await wait(200);
    }
  }
}, 40_000);

afterAll(async () => {
  edge?.kill();
  await vite?.close();
  outside?.closeAllConnections();
  outside?.close();
  // The browser lets go of its files a moment after it has ended.
  rmSync(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
}, 20_000);

/** Opens a page of the app; what is returned calls a function of sandbox-page.js there, and gives its result. */
async function open(path) {
  const { webSocketDebuggerUrl } = await (await fetch(`${devTools}/json/new?${pages}${path}`, { method: "PUT" })).json();
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((ok, no) => ((socket.onopen = ok), (socket.onerror = no)));
  let last = 0;
  const answers = new Map();
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    answers.get(id)?.({ result, error });
  };
  const evaluate = (expression) =>
    new Promise((ok, no) => {
      answers.set(++last, ({ result, error }) => {
        const wrong = error?.message ?? result.exceptionDetails?.exception?.description ?? result.exceptionDetails?.text;
        if (wrong) no(new Error(wrong));
        else ok(result.result.value);
      });
      socket.send(JSON.stringify({ id: last, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  while (!(await evaluate("'runPlugins' in window"))) await wait(50);
  return (f, ...args) => evaluate(`${f}(...${JSON.stringify(args)})`);
}

const twoHostile = () => [1, 2].map(() => `const OUTSIDE = "${OUTSIDE}";\n${hostile}`);
/** Longer than sandbox-page.js takes to give up. */
const TIMEOUT = 100_000;

// First, that what the hostile plugin tries is real: without the sandbox, it works.
it("a hostile plugin would get out of a plain worker", async () => {
  const both = await (await open("/dev"))("runFreely", twoHostile());
  expect([...arrived].sort()).toEqual(["EventSource", "WebSocket", "XMLHttpRequest", "commands", "fetch", "import()", "importScripts", "worker"]);
  for (const did of both) {
    // (The server only notes a WebSocket, and answers none. And no worker has a page.)
    expect(did.filter((l) => !l.startsWith("open")).sort()).toEqual(["blocked: WebSocket", "blocked: the notch's page", "blocked: the page", "done"]);
    expect(did).toHaveLength(15);
  }
  arrived.clear();
}, TIMEOUT);

describe.concurrent("in the sandbox", () => {
  it.each(["/app", "/dev"])("a hostile plugin gets nowhere (%s)", async (page) => {
    const { did: both, framesLeft } = await (await open(page))("runPlugins", twoHostile(), 0);
    expect([...arrived]).toEqual([]);
    for (const did of both) {
      expect(did.filter((l) => !l.startsWith("blocked"))).toEqual(["started", "no answer: other plugins", "done"]);
      expect(did).toHaveLength(16);
    }
    expect(framesLeft).toBe(0);
  }, TIMEOUT);

  /** Runs on while others are stopped. */
  const fine = `topNotch.on("button", () => topNotch.log("done"));`;

  it("a plugin that can't start, or sends too much, is stopped alone", async () => {
    const flood = `setTimeout(() => { for (;;) topNotch.button({ on: true }); }, 200)`;
    const { did } = await (await open("/app"))("runPlugins", [fine, "let a = 1;\nlet b = ;", "\n\nnope();", flood], 3);
    expect(did[0]).toEqual(["started", "done"]);
    expect(did[1]).toEqual([expect.stringMatching(/^stopped: .*SyntaxError.* \(main\.js line 2\)$/)]);
    expect(did[2]).toEqual([expect.stringMatching(/^stopped: .*nope is not defined.*main\.js:3/)]);
    expect(did[3].at(-1)).toBe("stopped: It sent too many messages");
  }, TIMEOUT);

  // These two take as long as a plugin gets to answer.
  it("a plugin that hangs is stopped alone", async () => {
    const { did } = await (await open("/app"))("runPlugins", [fine, "setTimeout(() => { for (;;); }, 200)"], 1);
    expect(did).toEqual([["started", "done"], ["started", "stopped: It stopped responding"]]);
  }, TIMEOUT);

  // What each having a process of its own is for (additionalBrowserArgs in tauri.conf.json).
  it("a plugin that uses up its memory is stopped alone", async () => {
    const greedy = "setTimeout(() => { const all = []; for (;;) all.push(new Array(1e4).fill(Math.random())); }, 200)";
    const { did } = await (await open("/app"))("runPlugins", [fine, greedy, fine], 1);
    expect(did).toEqual([["started", "done"], ["started", "stopped: It stopped responding"], ["started", "done"]]);
  }, TIMEOUT);
});
