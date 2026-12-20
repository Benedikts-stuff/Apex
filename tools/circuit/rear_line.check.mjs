/**
 * @fileoverview Checks that no flickering black line shows under the rear
 * wheel on hard acceleration (a thin straight line that is there for one
 * frame, goes and comes back).
 *
 * The cause was the contact shade (js/models.js axContact): the tread's
 * height over the road, R - sqrt(R^2 - s^2), rounded to just under 0 right
 * across the patch (s about 0) on the GPU; pow() of it gave NaN and the sun's
 * light at that pixel went black. The result: a line one pixel thin, square
 * to the bike through the contact patch, up to 2 m long, in the odd frame in
 * which a row of pixels fell on it.
 *
 * The real game runs in headless Chrome on the GPU (Metal on a Mac; sound
 * off: vol 0 before the page loads, and --mute-audio), drawn as the owner
 * sees it (device pixel ratio 2, 1440 x 900): a standing start (race, the
 * lights skipped), full throttle from the first frame, 140 frames at 60 Hz,
 * chase camera. Each frame a 320 x 200 px window round the rear contact patch
 * is read back. A pixel is a flicker when it is black (luminance under 60),
 * 40 darker than in the frame before and the frame after, and has plain road
 * (no darker than 70) 2 px above and below it (thin: the start line's
 * chequers, dark grey and 5 px and more, are not). 30 or more flickers within
 * 3 px of the line through a contact patch, square to the bike (rear or
 * front: where the shade's s is 0), are a line. Fails on any line.
 *
 *     node tools/circuit/rear_line.check.mjs \
 *         [track:bike:assist:quality[:pad] ...] [--old] [--root DIR] \
 *         [--save DIR]
 *
 * Default runs: Capo Vento with every bike on Off (pro); the Strada on Full
 * (easy) with the keys and with a pad's analog throttle; quality Medium (the
 * owner's level), and the Strada on High and Low; the Waldring and the pass
 * with the Strada.
 *
 * --old: puts the shade's old formula back into the shader at run time. The
 *     check must find the line then: a self-test of the check and of the GPU
 *     (a renderer that takes square roots exactly, like SwiftShader, never
 *     shows it).
 * --root DIR: serves another checkout (e.g. `git archive` of a commit before
 *     the fix).
 * --save DIR: saves the windows of the frames with a line and the frames
 *     either side, rl_<run>_<frame>.jpg.
 *
 * Before the runs it does the self-test (--old on the three SELF runs) and
 * stops (exit 2) if that finds no line at all.
 *
 * Needs python3 (serve.py) and Chrome: CHROME=<path>, else the usual place on
 * macOS or /usr/bin/google-chrome. SWIFTSHADER=1 draws on the CPU instead (the
 * self-test then fails: see above). Runs 3 at a time.
 */
import {spawn} from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {fileURLToPath} from 'url';

const argv = process.argv.slice(2);
const opt = (k) => {
  const i = argv.indexOf(k);
  if (i < 0) return null;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const ROOT = path.resolve(
    opt('--root') ||
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const SAVE = opt('--save');
const OLD = argv.includes('--old');
const ARGS = argv.filter((a) => !a.startsWith('--'));
// Runs the old formula shows the line in (on an M1 Pro: 2-8 lines each).
const SELF = [
  'capovento:strada:easy:medium',
  'waldring:strada:pro:medium',
  'capovento:rally:pro:medium',
];
const BIKES = [
  'strada',
  'corsa',
  'duetto',
  'saetta',
  'supermoto',
  'rally',
  'fumo',
  'terra',
];
const RUNS = ARGS.length ? ARGS : [
  ...BIKES.map((b) => 'capovento:' + b + ':pro:medium'),
  'capovento:strada:easy:medium',
  'capovento:strada:easy:medium:pad',
  'capovento:strada:pro:high',
  'capovento:strada:pro:low',
  'waldring:strada:pro:medium',
  'pass:strada:pro:medium',
];
const CHROME = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => fs.existsSync(p));
const GL = process.env.SWIFTSHADER ?
    ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] :
    process.platform === 'darwin' ? ['--use-angle=metal'] :
                                    ['--use-gl=angle'];
const FRAMES = 140;
const BLACK = 60;
const GREY = 70;
const STEP = 40;
const THIN = 2;
const NEAR = 3;
const LINE = 30;
const CW = 320;
const CH = 200;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The shade's formula before the fix (js/models.js axContact), for --old and
// the self-test.
const NEW_GL =
    'float gl = abs( s ) < R ? s * s / ( R + sqrt( max( 0.0, R * R - s * s ) ) ) : R;';
const OLD_GL = 'float gl = abs( s ) < R ? R - sqrt( R * R - s * s ) : R;';
const NEW_WE = 'sqrt( max( 0.0, 1.0 - e * e ) )';
const OLD_WE = 'sqrt( 1.0 - e * e )';

/**
 * Builds the in-page setup: the old formula back in (with old), then the
 * probe window.__rlShot that reads the window round the rear contact patch
 * every frame. The expression returns the GPU's renderer name.
 * @param {boolean} old Put the shade's old formula back into the shader.
 * @param {boolean} keep Keep JPEGs of the frames with a line (--save).
 * @return {string} The expression to evaluate in the page.
 */
const SETUP = (old, keep) => `(() => { const G = APEX, T = THREE;
  if (${old} && T.ShaderChunk.lights_pars_begin.indexOf(${
    JSON.stringify(
        OLD_GL)}) < 0) {      // (a checkout from before the fix has it already)
    const src = T.ShaderChunk.lights_pars_begin; if (src.indexOf(${
    JSON.stringify(
        NEW_GL)}) < 0) throw new Error('--old: neither formula is in the shader');
    T.ShaderChunk.lights_pars_begin = src.replace(${JSON.stringify(NEW_GL)}, ${
    JSON.stringify(
        OLD_GL)}).replace(${JSON.stringify(NEW_WE)}, ${JSON.stringify(OLD_WE)});
    G.world.scene.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m && m.userData.axContact && !m.userData.rlOld) { m.userData.rlOld = true; const k = m.customProgramCacheKey(); m.customProgramCacheKey = () => k + '|old'; m.needsUpdate = true; } });
  }
  const r = G._r.renderer, gl = r.getContext(), c = r.domElement, v = new T.Vector3(), px = new Uint8Array(${
    CW * CH * 4}), L = [], R = window.__rl = { lines: [], keep: {}, frames: 0 };
  const cv = document.createElement('canvas'); cv.width = ${CW}; cv.height = ${
    CH}; const cx = cv.getContext('2d'), id = cx.createImageData(${CW}, ${
    CH}), shots = [];
  const scr = (x, y, z) => { v.set(x, y, z).project(G._camera); return [(v.x * 0.5 + 0.5) * c.width, (v.y * 0.5 + 0.5) * c.height]; };
  const W = new T.Vector3(), N = new T.Vector3(), P = new T.Vector3();
  let lines = [];      // the drawn frame's lines through the two contact patches, square to the bike (where the shade's s is 0), in window pixels
  window.__rlShot = (f) => {
    const vis = G.vis[0]; vis.root.updateMatrixWorld(true); vis.root.getWorldPosition(P); N.set(0, 0, 1).applyQuaternion(vis.root.quaternion); N.y = 0; N.normalize();
    W.set(-vis.hx, 0, 0); vis.root.localToWorld(W); const [X, Y] = scr(W.x, P.y, W.z);
    const x0 = Math.max(0, Math.min(c.width - ${CW}, Math.round(X) - ${
    CW / 2})), y0 = Math.max(0, Math.min(c.height - ${CH}, Math.round(Y) - ${
    CH / 2}));
    const prevLines = lines; lines = [];
    for (const hx of [-vis.hx, vis.hx]) {      // (as contactUpdate places them: the patch at the root's height)
      W.set(hx, 0, 0); vis.root.localToWorld(W); const a = scr(W.x - N.x, P.y, W.z - N.z), b = scr(W.x + N.x, P.y, W.z + N.z);
      if (Math.abs(b[0] - a[0]) > 1) lines.push(Object.assign((x) => { const t = (x + x0 - a[0]) / (b[0] - a[0]); return ${
    CH} - 1 - (a[1] + (b[1] - a[1]) * t - y0); }, { at: hx < 0 ? 'rear' : 'front' }));      // row in the window (top down) at column x
    }
    gl.readPixels(x0, y0, ${CW}, ${CH}, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const lum = new Uint8Array(${CW * CH}); for (let i = 0; i < ${
    CW *
    CH}; i++) lum[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) | 0;
    L.push(lum); if (L.length > 3) L.shift(); R.frames++;
    if (${keep}) { for (let y = 0; y < ${CH}; y++) for (let x = 0; x < ${
    CW}; x++) { const s = ((${CH} - 1 - y) * ${CW} + x) * 4, d = (y * ${
    CW} + x) * 4; id.data[d] = px[s]; id.data[d + 1] = px[s + 1]; id.data[d + 2] = px[s + 2]; id.data[d + 3] = 255; } cx.putImageData(id, 0, 0); shots.push([f, cv.toDataURL('image/jpeg', 0.92)]); if (shots.length > 3) shots.shift(); }
    if (L.length < 3) return;
    // the frame before this one: black, darker than either side, and thin
    const [a, b, n] = L, fl = (i) => b[i] < ${BLACK} && b[i] + ${
    STEP} < a[i] && b[i] + ${STEP} < n[i];
    // (the rows are bottom up in what readPixels gives: row r from the top is ${
    CH} - 1 - r)
    let best = 0, row = -1, which = '';
    prevLines.forEach((ln) => {
      let cnt = 0, rs = 0;
      for (let x = 0; x < ${CW}; x++) {
        const r0 = Math.round(ln(x)); let hit = false;
        for (let r = r0 - ${NEAR}; r <= r0 + ${NEAR} && !hit; r++) { if (r < ${
    THIN} || r >= ${CH - THIN}) continue; const i = (${CH} - 1 - r) * ${
    CW} + x; hit = fl(i) && b[i - ${THIN * CW}] >= ${GREY} && b[i + ${
    THIN * CW}] >= ${GREY}; }
        if (hit) { cnt++; rs += r0; }
      }
      if (cnt > best) { best = cnt; row = Math.round(rs / cnt); which = ln.at; }
    });
    if (best >= ${
    LINE}) { R.lines.push({ frame: f - 1, px: best, at: which, row, speed: +G.player.speed.toFixed(1), pitch: +G.player.pitch.toFixed(2) }); if (${
    keep}) for (const [k, u] of shots) R.keep[k] = u; }
  };
  const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`;

/**
 * One run in its own headless Chrome: loads the game, starts the race, gives
 * full throttle and probes FRAMES frames.
 * @param {string} spec The run, track:bike:assist:quality[:pad].
 * @param {number} port The port serve.py listens on.
 * @param {boolean} old Put the shade's old formula back in (--old).
 * @return {!Promise<!Object>} The lines found ({frame, px, at, row, speed,
 *     pitch}), frames, speed, crashed, thr and the GPU's name.
 */
async function run(spec, port, old) {
  const [track, bike, assist, quality, pad] = spec.split(':');
  const dbg = 9300 + Math.floor(Math.random() * 600);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-rl-'));
  const ch = spawn(
      CHROME,
      [
        '--headless=new',
        '--remote-debugging-port=' + dbg,
        '--user-data-dir=' + prof,
        ...GL,
        '--ignore-gpu-blocklist',
        '--force-device-scale-factor=2',
        '--mute-audio',
        '--no-first-run',
        '--window-size=1440,900',
        'about:blank',
      ],
      {stdio: 'ignore'});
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
    const ws = new WebSocket(tgt.webSocketDebuggerUrl);
    await new Promise((r) => {
      ws.onopen = r;
    });
    let id = 0;
    const pend = new Map();
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && pend.has(d.id)) {
        pend.get(d.id)(d);
        pend.delete(d.id);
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
    // The sound off before anything of the game runs; with :pad, a pad whose
    // right trigger is window.__padT (analog throttle).
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source:
          `try { const o = JSON.parse(localStorage.getItem('apex3_settings') || '{}'); Object.assign(o, { vol: 0, lang: 'de', quality: '${
              quality}', bike: '${
              bike}', cam: 'chase', mode: 'race', trackMoved: 1, opp: 1, track: '${
              track}', sky: 'violet', assist: '${
              assist}' }); localStorage.setItem('apex3_settings', JSON.stringify(o)); } catch (e) {}` +
          (pad ?
               `\nwindow.__padT = 0; navigator.getGamepads = () => [{ connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ value: i === 7 ? window.__padT : 0, pressed: i === 7 && window.__padT > 0.5 })) }];` :
               ''),
    });
    await send(
        'Page.navigate', {url: 'http://127.0.0.1:' + port + '/index.html'});
    let up = false;
    for (let k = 0; k < 600 && !up; k++) {
      await sleep(1000);
      try {
        up =
            await ev('!!(window.APEX && APEX._ready && APEX.state === "menu")');
      } catch (e) { /* loading */
      }
    }
    if (!up) throw new Error('the game did not load');
    const set = JSON.parse(await ev(
        'JSON.stringify({ vol: APEX._settings.vol, track: APEX._settings.track, bike: APEX._settings.bike, q: APEX._settings.quality })'));
    if (set.vol !== 0 || set.track !== track || set.bike !== bike ||
        set.q !== quality) {
      throw new Error('settings not taken: ' + JSON.stringify(set));
    }
    await ev(
        '(() => { const G = APEX; G._manual = true; G._ui.startFromMenu(); })()');
    // START builds the world: up to 10 min on a busy machine.
    for (let k = 0; k < 2000; k++) {
      await sleep(300);
      if (await ev('APEX.state === "countdown" || APEX.state === "race"')) {
        break;
      }
    }
    if (await ev('APEX.track.id') !== track) {
      throw new Error(
          'START built another track: ' + await ev('APEX.track.id'));
    }
    const gpu = await ev(SETUP(!!old, !!SAVE));
    // The lights skipped: half a second to green, standing still; then full
    // throttle from the first frame.
    await ev(
        '(() => { const G = APEX; G.lightsT = G.goT - 0.3; window.__rlT = performance.now(); for (let q = 0; q < 30; q++) { __rlT += 1000 / 60; G._r.frame(__rlT); } })()');
    if (await ev('APEX.state') !== 'race') throw new Error('no start');
    await ev(
        pad ?
            'window.__padT = 1' :
            `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))`);
    for (let f = 0; f < FRAMES; f += 10) {
      await ev(`(() => { const G = APEX; for (let q = ${f}; q < ${
          Math.min(
              FRAMES,
              f + 10)}; q++) { __rlT += 1000 / 60; G._r.frame(__rlT); __rlShot(q); } })()`);
    }
    const res = await ev(
        '(() => ({ lines: __rl.lines, keep: __rl.keep, frames: __rl.frames, speed: +APEX.player.speed.toFixed(1), crashed: APEX.player.crashed, thr: +APEX.player.throttle.toFixed(2) }))()');
    if (SAVE) {
      fs.mkdirSync(SAVE, {recursive: true});
      for (const k in res.keep) {
        fs.writeFileSync(
            path.join(
                SAVE,
                'rl_' + (old ? 'old_' : '') + spec.replace(/:/g, '_') + '_' +
                    k + '.jpg'),
            Buffer.from(res.keep[k].split(',')[1], 'base64'));
      }
    }
    delete res.keep;
    res.gpu = gpu;
    ws.close();
    return res;
  } finally {
    ch.kill('SIGKILL');
    try {
      fs.rmSync(prof, {recursive: true, force: true});
    } catch (e) { /* in use */
    }
  }
}

const port = 8700 + Math.floor(Math.random() * 200);
const srv = spawn(
    'python3', [path.join(ROOT, 'serve.py'), String(port)], {stdio: 'ignore'});
let bad = 0;
const show = (spec, r, old) =>
    (r.lines.length ? (old ? 'ok   (--old) ' : 'FAIL ') :
                      (old ? 'FAIL (--old) ' : 'ok   ')) +
    spec + ': ' + r.lines.length + ' line(s) in ' + r.frames + ' frames' +
    (r.lines.length ? ' ' + JSON.stringify(r.lines.slice(0, 4)) : '') + ' (' +
    r.speed + ' m/s after ' + (r.frames / 60).toFixed(1) + ' s at throttle ' +
    r.thr + (r.crashed ? ', crashed' : '') + ')';
try {
  for (let k = 0; k < 40; k++) {
    await sleep(250);
    try {
      await fetch('http://127.0.0.1:' + port + '/index.html');
      break;
    } catch (e) { /* starting */
    }
  }
  // The self-test: with the old formula this GPU must show the line, else the
  // check cannot judge it.
  if (!OLD) {
    const rs = await Promise.all(SELF.map(
        (st) =>
            run(st, port, true).catch((e) => ({err: e.message, lines: []}))));
    SELF.forEach(
        (st, k) => console.log(
            'self-test' + (rs[k].gpu ? ' on ' + rs[k].gpu : '') + ': ' +
            (rs[k].err ? 'FAIL ' + st + ': ' + rs[k].err :
                         show(st, rs[k], true))));
    if (!rs.some((r) => r.lines.length)) {
      console.log(
          'this renderer does not show the old line: the check cannot judge (draw on the GPU, not SwiftShader)');
      srv.kill();
      process.exit(2);
    }
  }
  const out = new Map();
  const queue = RUNS.slice();
  await Promise.all([0, 1, 2].map(async () => {
    while (queue.length) {
      const s = queue.shift();
      try {
        out.set(s, await run(s, port, OLD));
      } catch (e) {
        out.set(s, {err: e.message});
      }
    }
  }));
  for (const s of RUNS) {
    const r = out.get(s);
    if (r.err) {
      bad++;
      console.log('FAIL ' + s + ': ' + r.err);
      continue;
    }
    if (!!r.lines.length !== OLD) bad++;
    console.log(show(s, r, OLD));
  }
} finally {
  srv.kill();
}
console.log(
    OLD ?
        (bad ? bad +
                 ' run(s) without the old line (no flicker there in these frames)' :
               'the old formula shows the line in every run') :
        bad ? bad + ' run(s) with a flickering line under the rear wheel' :
              'all ok');
process.exit(OLD ? 0 : bad ? 1 : 0);
