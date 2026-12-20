/**
 * @fileoverview Headless Chrome harness for the UI checks: the real game in
 * headless Chrome, driven over CDP. Sound is off (vol 0 in apex3_settings
 * before the page loads, and --mute-audio).
 *
 * Usage:
 *     const srv = await startServer({lobby});
 *     const page = await openGame(srv.port, {settings, query, host, cpu, net});
 *     page.ev(expr) / reload() / key(code) / pad(state|[states]|null) /
 *         shot(file) / waitFor(expr, ms) / requests() / logs() / close();
 *     srv.stop();
 *
 * openGame options beyond the obvious:
 * - `file: true` opens index.html from file:// (no server; port unused).
 * - `size` ([w, h], default [640, 360]) is the window.
 * - `storage` ({key: value}) goes into localStorage before the page loads
 *   (e.g. apex_online_v1: a player with a name).
 * - `init` (a script's text) runs in the page before the game's own scripts,
 *   from its first load on (e.g. a check's stand-in for a server answer).
 *
 * Page readers:
 * - requests(): the URLs the page asked for so far (CDP
 *   Network.requestWillBeSent).
 * - errors(): the console's errors so far as text (an uncaught exception,
 *   console.error, a failed load such as a 404; CDP Runtime and Log).
 * - logs(): every console message so far, of any level (console.*, a log
 *   entry, an exception), as text with its arguments (CDP's own, as JSON).
 *
 * Needs python3 and Chrome: CHROME=<path>, else the usual place on macOS or
 * /usr/bin/google-chrome.
 */
import {spawn} from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {fileURLToPath} from 'url';

/** @const {string} The repository root. */
export const ROOT =
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/**
 * The Chrome binary: $CHROME, else the usual place on macOS or Linux;
 * undefined when none is found.
 * @const {string|undefined}
 */
export const CHROME = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => fs.existsSync(p));
/**
 * Waits.
 * @param {number} ms Time to wait [ms].
 * @return {!Promise<void>}
 */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts serve.py (or, with lobby, tools/lobbyserve.py: the game plus a
 * stand-in for the online parts) on a random port 8700-8899. A port another
 * server already holds (another checkout's checks) makes ours exit at once:
 * then it tries another port, never talking to that other server.
 * APEX_SERVE=node serves the game from server/server.js instead (not with
 * lobby).
 * @param {{lobby: (boolean|undefined)}=} options lobby: serve with the
 *     online stand-in.
 * @return {!Promise<{port: number, stop: function()}>}
 */
export async function startServer({lobby = false} = {}) {
  for (let tries = 0; tries < 5; tries++) {
    const port = 8700 + Math.floor(Math.random() * 200);
    // APEX_SERVE=node: the game files from server/server.js, as on the root
    // server (cache headers, compression). Offline like serve.py: its API
    // answers without a database all the same, and the checks expect none
    // (server/test.js checks the API).
    const proc = !lobby && process.env.APEX_SERVE === 'node' ?
        spawn(process.execPath, [path.join(ROOT, 'server/server.js')], {
          stdio: 'ignore',
          env: Object.assign(
              {}, process.env, {APEX_PORT: String(port), APEX_NO_API: '1'}),
        }) :
        spawn(
            'python3',
            [
              path.join(ROOT, lobby ? 'tools/lobbyserve.py' : 'serve.py'),
              String(port),
            ],
            {stdio: 'ignore'});
    let up = false;
    let gone = false;
    proc.on('exit', () => {
      gone = true;
    });
    for (let k = 0; k < 80 && !up && !gone; k++) {
      await sleep(250);
      try {
        await fetch('http://127.0.0.1:' + port + '/');
        up = !gone;
      } catch (e) { /* starting */
      }
    }
    if (up) {
      await sleep(300);
      if (!gone) return {port, stop: () => proc.kill('SIGKILL')};
    }
    proc.kill('SIGKILL');
  }
  throw new Error('the server did not start');
}

/**
 * Opens the game in a fresh headless Chrome (own profile, SwiftShader GL,
 * muted) and returns a handle to drive it; see the file overview.
 * @param {number} port The server's port (unused with file: true).
 * @param {{settings: (!Object|undefined), query: (string|undefined),
 *     host: (string|undefined), cpu: (number|undefined),
 *     net: (?{mbit: number, latencyMs: (number|undefined)}|undefined),
 *     storage: (!Object|undefined), init: (string|undefined),
 *     file: (boolean|undefined), size: (!Array<number>|undefined)}=} options
 *     settings: merged into apex3_settings (vol forced to 0); query: appended
 *     to /index.html; host: default localhost; cpu: CPU throttling rate;
 *     net: emulated bandwidth [Mbit/s] and latency [ms]; storage, init, file,
 *     size: see the file overview.
 * @return {!Promise<!Object>} The page handle (ev, cdp, reload, key, pad,
 *     shot, waitFor, requests, errors, logs, close).
 */
export async function openGame(port, {
  settings = {},
  query = '',
  host = 'localhost',
  cpu = 1,
  net = null,
  storage = {},
  init = '',
  file = false,
  size = [640, 360],
} = {}) {
  if (!CHROME) throw new Error('no Chrome: set CHROME=<path>');
  const dbg = 9300 + Math.floor(Math.random() * 600);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-ui-'));
  const ch = spawn(
      CHROME,
      [
        '--headless=new',
        '--remote-debugging-port=' + dbg,
        '--user-data-dir=' + prof,
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--mute-audio',
        '--no-first-run',
        '--window-size=' + size.join(','),
        'about:blank',
      ],
      {stdio: 'ignore'});
  let ws;
  const cleanup = () => {
    try {
      if (ws) ws.close();
    } catch (e) { /* closed */
    }
    ch.kill('SIGKILL');
    try {
      fs.rmSync(prof, {recursive: true, force: true});
    } catch (e) { /* in use */
    }
  };
  try {
    let tgt;
    for (let k = 0; k < 60 && !tgt; k++) {
      await sleep(300);
      try {
        tgt = (await (await fetch('http://127.0.0.1:' + dbg + '/json')).json())
                  .find((t) => t.type === 'page');
      } catch (e) { /* not up yet */
      }
    }
    if (!tgt) throw new Error('no Chrome');
    ws = new WebSocket(tgt.webSocketDebuggerUrl);
    await new Promise((r) => {
      ws.onopen = r;
    });
    let id = 0;
    const pend = new Map();
    const reqs = [];
    const errs = [];
    const logs = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && pend.has(d.id)) {
        pend.get(d.id)(d);
        pend.delete(d.id);
      } else if (d.method === 'Network.requestWillBeSent') {
        reqs.push(d.params.request.url);
      } else if (d.method === 'Runtime.exceptionThrown') {
        errs.push(
            'exception: ' +
            ((d.params.exceptionDetails.exception || {}).description ||
             d.params.exceptionDetails.text));
        logs.push('exception: ' + JSON.stringify(d.params.exceptionDetails));
      } else if (d.method === 'Runtime.consoleAPICalled') {
        if (d.params.type === 'error') {
          errs.push(
              'console.error: ' +
              d.params.args
                  .map((a) => a.value != null ? a.value : a.description)
                  .join(' '));
        }
        logs.push(
            'console.' + d.params.type + ': ' + JSON.stringify(d.params.args));
      } else if (d.method === 'Log.entryAdded') {
        if (d.params.entry.level === 'error') {
          errs.push(
              d.params.entry.source + ': ' + d.params.entry.text +
              (d.params.entry.url ? ' ' + d.params.entry.url : ''));
        }
        logs.push(
            d.params.entry.level + ' ' + d.params.entry.source + ': ' +
            d.params.entry.text +
            (d.params.entry.url ? ' ' + d.params.entry.url : ''));
      }
    };
    const send = (method, params = {}) => new Promise((r) => {
      const i = ++id;
      pend.set(i, r);
      ws.send(JSON.stringify({id: i, method, params}));
    });
    const ev = async (expr) => {
      const r = await send(
          'Runtime.evaluate',
          {expression: expr, awaitPromise: true, returnByValue: true});
      if (r.result.exceptionDetails) {
        throw new Error(
            JSON.stringify(r.result.exceptionDetails).slice(0, 600));
      }
      return r.result.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Log.enable');
    if (cpu !== 1) await send('Emulation.setCPUThrottlingRate', {rate: cpu});
    if (net) {
      await send('Network.emulateNetworkConditions', {
        offline: false,
        latency: net.latencyMs || 0,
        downloadThroughput: net.mbit * 125000,
        uploadThroughput: net.mbit * 125000,
      });
    }
    // The settings (sound off) before anything of the game runs.
    // trackMoved: a track a check asks for stays (js/game.js moves a stored
    // pass without a best once); first_ride.check.mjs sets it to 0.
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try { const o = JSON.parse(localStorage.getItem('apex3_settings') || '{}'); Object.assign(o, { trackMoved: 1 }, ${
          JSON.stringify(
              settings)}, { vol: 0 }); localStorage.setItem('apex3_settings', JSON.stringify(o)); for (const [k, v] of Object.entries(${
          JSON.stringify(
              storage)})) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {}`,
    });
    // No real controller: a pad plugged into this Mac shows up in headless
    // Chrome too, and the game then takes the player for a pad rider (lobby
    // rows, pad-only inputs). The checks' own pads come through page.pad,
    // which replaces getGamepads again; their made-up connect events pass.
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source:
          `navigator.getGamepads = () => [null, null, null, null]; for (const t of ['gamepadconnected', 'gamepaddisconnected']) window.addEventListener(t, (e) => { if (window.Gamepad && e.gamepad instanceof Gamepad) e.stopImmediatePropagation(); }, true);`,
    });
    // The check's own script, before the game's scripts.
    if (init) {
      await send('Page.addScriptToEvaluateOnNewDocument', {source: init});
    }
    const url = (file ? 'file://' + ROOT : 'http://' + host + ':' + port) +
        '/index.html' + query;
    await send('Page.navigate', {url});
    const page = {
      // cdp: a raw DevTools call, e.g. touch emulation.
      ev,
      cdp: async (method, params) => (await send(method, params)).result,
      // The same address once more, with whatever the browser cache keeps now.
      reload: () => send('Page.navigate', {url}),
      key: async (code) => {
        await ev(
            `(() => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: ${
                JSON.stringify(code)}, key: ${
                JSON.stringify(
                    code)}, bubbles: true, cancelable: true })); })()`);
      },
      // pad(state): ONE fake pad at index 0; pad([s0, s1, ...]): one per index
      // (null = none there); pad(null): none. A state is {id, mapping
      // ('standard' unless given), buttons: [values], axes: [4 values]}.
      pad: async (state) => {
        const list = state ? (Array.isArray(state) ? state : [state]) : [];
        await ev(`(() => { const L = ${
            JSON.stringify(
                list)}; const pads = [0, 1, 2, 3].map((i) => { const s = L[i]; if (!s) return null; const btn = (s.buttons || []).map((v) => ({ pressed: v > 0.5, touched: v > 0.5, value: v })); return { id: s.id || 'Standard Gamepad', index: i, connected: true, mapping: s.mapping === undefined ? 'standard' : s.mapping, timestamp: performance.now(), buttons: btn, axes: s.axes || [0, 0, 0, 0] }; }); navigator.getGamepads = () => pads; })()`);
      },
      shot: async (file) => {
        const r = await send('Page.captureScreenshot', {format: 'png'});
        if (!r.result || !r.result.data) throw new Error('no screenshot');
        fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
      },
      waitFor: async (expr, ms = 60000) => {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) {
          try {
            if (await ev('!!(' + expr + ')')) return;
          } catch (e) { /* loading */
          }
          await sleep(250);
        }
        throw new Error('timed out waiting for: ' + expr);
      },
      requests: () => reqs.slice(),
      errors: () => errs.slice(),
      logs: () => logs.slice(),
      close: async () => cleanup(),
    };
    return page;
  } catch (e) {
    cleanup();
    throw e;
  }
}
