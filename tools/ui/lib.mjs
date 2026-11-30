/* APEX: headless Chrome harness for the UI checks. The real game in headless Chrome driven over CDP (sound off: vol 0 in
   apex3_settings before the page loads, and --mute-audio).
     const srv = await startServer({ lobby }); const page = await openGame(srv.port, { settings, query, host, cpu, net });
     page.ev(expr) / key(code) / pad(state|null) / shot(file) / waitFor(expr, ms) / close();   srv.stop()
   Needs python3 and Chrome: CHROME=<path>, else the usual place on macOS or /usr/bin/google-chrome. */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// serve.py (or, with lobby, tools/lobbyserve.py: the game plus a stand-in for the online parts) on a random port 8700-8899
export async function startServer({ lobby = false } = {}) {
  const port = 8700 + Math.floor(Math.random() * 200);
  const proc = spawn('python3', [path.join(ROOT, lobby ? 'tools/lobbyserve.py' : 'serve.py'), String(port)], { stdio: 'ignore' });
  let up = false;
  for (let k = 0; k < 80 && !up; k++) { await sleep(250); try { await fetch('http://127.0.0.1:' + port + '/'); up = true; } catch (e) { /* starting */ } }
  if (!up) { proc.kill('SIGKILL'); throw new Error('the server did not start'); }
  return { port, stop: () => proc.kill('SIGKILL') };
}

export async function openGame(port, { settings = {}, query = '', host = 'localhost', cpu = 1, net = null } = {}) {
  if (!CHROME) throw new Error('no Chrome: set CHROME=<path>');
  const dbg = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-ui-'));
  const ch = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + prof, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--no-first-run', '--window-size=640,360', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const cleanup = () => { try { if (ws) ws.close(); } catch (e) { /* closed */ } ch.kill('SIGKILL'); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* in use */ } };
  try {
    let tgt; for (let k = 0; k < 60 && !tgt; k++) { await sleep(300); try { tgt = (await (await fetch('http://127.0.0.1:' + dbg + '/json')).json()).find((t) => t.type === 'page'); } catch (e) { /* not up yet */ } }
    if (!tgt) throw new Error('no Chrome');
    ws = new WebSocket(tgt.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
    let id = 0; const pend = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600)); return r.result.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    if (cpu !== 1) await send('Emulation.setCPUThrottlingRate', { rate: cpu });
    if (net) { await send('Network.enable'); await send('Network.emulateNetworkConditions', { offline: false, latency: net.latencyMs || 0, downloadThroughput: net.mbit * 125000, uploadThroughput: net.mbit * 125000 }); }
    // the settings (sound off) before anything of the game runs
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { const o = JSON.parse(localStorage.getItem('apex3_settings') || '{}'); Object.assign(o, ${JSON.stringify(settings)}, { vol: 0 }); localStorage.setItem('apex3_settings', JSON.stringify(o)); } catch (e) {}` });
    await send('Page.navigate', { url: 'http://' + host + ':' + port + '/index.html' + query });
    const page = {
      ev,
      key: async (code) => { await ev(`(() => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: ${JSON.stringify(code)}, key: ${JSON.stringify(code)}, bubbles: true, cancelable: true })); })()`); },
      pad: async (state) => {
        await ev(state ? `(() => { const s = ${JSON.stringify(state)}, btn = (s.buttons || []).map((v) => ({ pressed: v > 0.5, touched: v > 0.5, value: v })), pad = { id: s.id || 'Standard Gamepad', index: 0, connected: true, mapping: s.mapping === undefined ? 'standard' : s.mapping, timestamp: performance.now(), buttons: btn, axes: s.axes || [0, 0, 0, 0] }; navigator.getGamepads = () => [pad, null, null, null]; })()` : '(() => { navigator.getGamepads = () => [null, null, null, null]; })()');
      },
      shot: async (file) => { const r = await send('Page.captureScreenshot', { format: 'png' }); if (!r.result || !r.result.data) throw new Error('no screenshot'); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); },
      waitFor: async (expr, ms = 60000) => {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) { try { if (await ev('!!(' + expr + ')')) return; } catch (e) { /* loading */ } await sleep(250); }
        throw new Error('timed out waiting for: ' + expr);
      },
      close: async () => cleanup(),
    };
    return page;
  } catch (e) { cleanup(); throw e; }
}
