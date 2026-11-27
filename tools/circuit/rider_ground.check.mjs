/* APEX: the rider never goes into the ground you see (Task 12: "der Fahrer versinkt bei voller Schräglage teilweise im Boden").
   The real game in headless Chrome (sound off: vol 0 before the page loads, and --mute-audio): the AI rides a lap of each track on each
   bike; every second frame every drawn vertex of the rider (the limbs and joints of AX.RiderBatch, the torso, the helmet, the boots
   and the knee sliders) lower than 25 cm over the road is put against the surface drawn under it - the road ribbons (psRoad,
   psRoadPartner), the edge skirt, the ground meshes and the fine ground (world.surf), triangle by triangle.
     node tools/circuit/rider_ground.check.mjs [track:bike ...]      (default: the four circuits and the pass, two bikes on Capo Vento)
   Then a sweep at the lean limit: every 20 m of the lap, in the middle of the road and 0.8 m in from either edge, leaned either way
   as far as the bike goes and the rider's weight adds (maxLean + 9 degrees), hung off: the pose settled (js/models.js syncBike, 30
   frames) and measured the same way; each pose also holding up a front that slips away (saveK 1: the elbow goes down to the road,
   js/models.js elbowReach - in a lap the AI hardly ever gets there), and once on the brakes turning in, the inside leg off the peg.
   Fails if a part of the rider lies more than TOL inside that surface (on a circuit; TOL_PASS on the pass), or if a knee slider or an
   elbow or a boot that is down (rig.kneeDown, rig.elbowDown, rig.footDown: its scrape line is drawn) does not touch it (its mean
   more than TOUCH from it). The bike itself is listed, not judged (its tyres sit 1.4 cm into the
   ribbon by design: the bike stands on the road's height + 6 mm, the ribbon is drawn 2 cm over it; the exhaust's flame is left out).
   The pass's ribbon is one quad from barrier to barrier (js/passstyle.js): it parts from the road's height by up to 1 cm in its
   hairpins, and the knee slider, which touches the road's height + 2 cm, goes that far into it there - hence TOL_PASS 1.2 cm.
   Needs python3 (serve.py) and Chrome: CHROME=<path>, else the usual place on macOS or /usr/bin/google-chrome. Runs 3 at a time. */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOL = 0.005, TOL_PASS = 0.012, TOUCH = 0.005, JUMP = 0.015;      // [m] (JUMP: a kick in one frame; a contact made or let go at a quick lean scores up to ~1.1 cm)
const PAIRS = process.argv.slice(2).length ? process.argv.slice(2) : ['capovento:duetto', 'capovento:corsa', 'mesaroja:duetto', 'waldring:duetto', 'waldmoto:supermoto', 'pass:duetto'];
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the probe that runs in the page: the drawn surface in 1 m cells, the rider's drawn parts, and per frame the deepest point of each part
const SETUP = `(() => { const G = APEX, w = G.world, T = THREE, cells = new Map(), tri = [], v = new T.Vector3();
  w.scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible) return; const n = o.name;
    const k = n === 'psRoad' ? 'road' : n === 'psRoadPartner' ? 'partner road' : n === 'psEdgeSkirt' ? 'edge skirt' : (o.material === w.terrainMat && n !== 'psFine' && n !== 'psCoarse') ? 'ground' : null; if (!k) return;
    o.updateMatrixWorld(true); const p = o.geometry.attributes.position, ix = o.geometry.index, nT = ix ? ix.count / 3 : p.count / 3;
    const at = (q) => { v.fromBufferAttribute(p, q).applyMatrix4(o.matrixWorld); return [v.x, v.y, v.z]; };
    for (let f = 0; f < nT; f++) {
      const a = at(ix ? ix.getX(f * 3) : f * 3), b = at(ix ? ix.getX(f * 3 + 1) : f * 3 + 1), c = at(ix ? ix.getX(f * 3 + 2) : f * 3 + 2), K = tri.length; tri.push([a, b, c, k]);
      for (let cx = Math.floor(Math.min(a[0], b[0], c[0])); cx <= Math.floor(Math.max(a[0], b[0], c[0])); cx++) for (let cz = Math.floor(Math.min(a[2], b[2], c[2])); cz <= Math.floor(Math.max(a[2], b[2], c[2])); cz++) {
        const key = cx * 100003 + cz; let L = cells.get(key); if (!L) cells.set(key, L = []); L.push(K);
      }
    }
  });
  const TOP = { y: 0, k: '' };
  const top = (x, z) => {
    TOP.y = w.surf ? w.surf(x, z).y : -1e9; TOP.k = 'fine ground'; const L = cells.get(Math.floor(x) * 100003 + Math.floor(z)); if (!L) return TOP;
    for (const K of L) {
      const [a, b, c, k] = tri[K], d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, vv = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, q = 1 - u - vv;
      if (u >= -1e-5 && vv >= -1e-5 && q >= -1e-5) { const y = u * a[1] + vv * b[1] + q * c[1]; if (y > TOP.y) { TOP.y = y; TOP.k = k; } }
    }
    return TOP;
  };
  const vis = G.vis[0], rig = vis.rider, RB = AX.RiderBatch, parts = [], M = new T.Matrix4(), name = new Map(), armOf = new Map();
  rig.parts.arms.forEach((A, s) => [A.up, A.lo, A.el].forEach((o) => o.traverse((c) => armOf.set(c, s))));      // (the arm at the elbow, either side)
  rig.parts.arms.forEach((A, s) => { name.set(A.el, 'elbow'); name.set(A.sh, 'shoulder'); });
  rig.parts.legs.forEach((Lg, s) => { name.set(Lg.kn, 'knee'); name.set(Lg.hip, 'hip'); });
  const arr = (pa) => { const a = new Float32Array(pa.count * 3); for (let q = 0; q < pa.count; q++) { a[q * 3] = pa.getX(q); a[q * 3 + 1] = pa.getY(q); a[q * 3 + 2] = pa.getZ(q); } return a; };
  for (const e of RB.entries) if (e.owner === vis) parts.push({ lab: 'rider ' + (name.get(e.mesh) || e.key.replace(/^rider:/, '')), P: arr(RB.geos[e.key].attributes.position), mat: () => (e.scale ? M.multiplyMatrices(e.mesh.matrixWorld, e.scale) : M.copy(e.mesh.matrixWorld)), o: null, arm: armOf.has(e.mesh) ? armOf.get(e.mesh) : -1 });
  const seen = new Set(RB.entries.filter((e) => e.owner === vis).map((e) => e.mesh));
  const walk = (root, tag) => root.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || seen.has(o) || o.userData.rb || !o.geometry || !o.geometry.attributes.position || (tag === 'bike' && o.material && o.material.isShaderMaterial)) return; seen.add(o);      // (not the exhaust's flame and glow)
    parts.push({ lab: tag + (o === rig.torso ? ' torso' : tag === 'bike' ? ' (all parts)' : ' ' + (o.name || 'helmet')), P: arr(o.geometry.attributes.position), mat: () => M.copy(o.matrixWorld), o }); });
  walk(rig.group, 'rider'); walk(vis.root, 'bike');
  const mk = () => ({ frames: 0, parts: {}, kneeDown: { n: 0, sum: 0, min: 1e9, max: -1e9 }, elbowDown: { n: 0, sum: 0, min: 1e9, max: -1e9 }, footDown: { n: 0, sum: 0, min: 1e9, max: -1e9 } });
  const res = window.__rg = mk(), sweep = window.__rgSweepRes = mk();
  const stat = (k, v) => { k.n++; k.sum += v; k.min = Math.min(k.min, v); k.max = Math.max(k.max, v); };
  window.__rgProbe = (res) => {
    const b = G.player, t = b.track; if (b.crashed || G.state !== 'race') return; const base = t.roadY(b.x, b.z, b.idx); res.frames++; let knee = -1e9, boot = -1e9; const arm = [-1e9, -1e9];
    for (const q of parts) {
      if (q.o) { let shown = true; for (let o = q.o; o; o = o.parent) if (!o.visible) { shown = false; break; } if (!shown) continue; }
      const m = q.mat().elements, P = q.P; let worst = -1e9, wx = 0, wz = 0, wk = '';
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2], wy = m[1] * x + m[5] * y + m[9] * z + m[13]; if (wy > base + 0.25) continue;
        const X = m[0] * x + m[4] * y + m[8] * z + m[12], Z = m[2] * x + m[6] * y + m[10] * z + m[14], tp = top(X, Z), d = tp.y - wy;
        if (d > worst) { worst = d; wx = X; wz = Z; wk = tp.k; }
      }
      if (worst <= -1e8) continue;
      if (q.lab === 'rider kneepuck:slider') knee = Math.max(knee, worst);
      if (q.arm >= 0) arm[q.arm] = Math.max(arm[q.arm], worst);
      if (q.lab === 'rider boot' || q.lab === 'rider boot:slider') boot = Math.max(boot, worst);
      const r = res.parts[q.lab] || (res.parts[q.lab] = { max: -1e9, over: 0, frames: 0 }); r.frames++; if (worst > ${TOL}) r.over++;
      if (worst > r.max) { const j = t.nearest(wx, wz, b.idx); r.max = worst; r.at = { s: +(b.idx * t.ds).toFixed(1), lat: +t.lateral(j, wx, wz).toFixed(2), lean: +(Math.abs(b.lean) * 57.3).toFixed(1), surf: wk }; }
    }
    if ((rig.kneeDown[0] || rig.kneeDown[1]) && knee > -1e8) stat(res.kneeDown, knee);
    for (let s = 0; s < 2; s++) if (rig.elbowDown[s] && arm[s] > -1e8) stat(res.elbowDown, arm[s]);
    if ((rig.footDown[0] || rig.footDown[1]) && boot > -1e8) stat(res.footDown, boot);
  };
  // the sweep at the lean limit (after the lap: the player's state is set by hand, the physics is not stepped again)
  window.__rgSweep = () => {
    const b = G.player, t = b.track, ml = (b.spec.maxLean + 9) * Math.PI / 180, N = t.open ? t.n - 1 : t.n, step = Math.max(1, Math.round(20 / t.ds)); let k = 0;
    G.state = 'race';      // (an open road's run is over by now: the probe only looks at a race)
    for (let i = 2; i < N - 2; i += step) for (const off of [-(t.hw - 0.8), 0, t.hw - 0.8]) for (const sg of [-1, 1]) for (const mode of ['lean', 'save', 'leg']) {
      const save = mode === 'save' ? 1 : 0, leg = mode === 'leg';      // leg: on the brakes, turning in at 24 degrees, the inside leg off the peg (the boot hovers)
      const x = t.px[i] + t.nx[i] * off, z = t.pz[i] + t.nz[i] * off, j = (i + 1) % t.n;
      Object.assign(b, { x, z, y: t.roadY(x, z, i), idx: i, yaw: Math.atan2(t.pz[j] - t.pz[i], t.px[j] - t.px[i]), lean: sg * (leg ? 0.42 : ml), hang: sg * (leg ? 0.4 : 1), hangIn: leg ? 0.4 : 1, speed: leg ? 22 : 30, steer: 0, brake: leg ? 0.6 : 0, rearBrake: 0, throttle: leg ? 0 : 0.3,
        fb: 0, pitch: 0, slope: (t.py[j] - t.py[i]) / t.ds, slipAngle: 0, saveK: save, surf: AX.SURF.ROAD, suspF: 0, suspR: 0, airF: false, airR: false, aLong: 0, crashed: false, riderOn: false });
      Object.assign(vis, leg ? { dgRolled: true, dgOn: true, dgAmt: 1, dgSide: sg } : { dgRolled: false, dgOn: false, dgSide: 0 });
      for (let f = 0; f < 30; f++) AX.Models.syncBike(vis, b, 1 / 60, (k++) / 60);
      G.world.scene.updateMatrixWorld(); RB.flush(G.world.scene); __rgProbe(sweep);
    }
    return sweep.frames;
  };
  /* continuity: the pose as the lean comes and goes, frame by frame at 60 Hz (upright, over 0.75 s (eased in and out) down to the
     lean of the sweep, held, back up; the same three ways), at 8 places round the lap, in the middle and 0.8 m in from the edge on the inside. Per joint
     (knee, elbow, ankle - against the bike, not leaned with it: in its root's frame, in metres) the largest move in one frame, and
     the largest kick: how far one frame's move stands out the same way from the moves on both sides of it (the smaller of the two
     differences; 0 where it lies between them). A swell keeps it small, and so does a joint that lands on the road or leaves it (its
     move changes once, at a frame or over two, and stays); a joint that jumps in one frame - and goes on from there, or back - makes
     it as big as the jump */
  window.__rgRamp = () => {
    const b = G.player, t = b.track, ml = (b.spec.maxLean + 9) * Math.PI / 180, N = t.open ? t.n - 1 : t.n, sc = vis.scale || 1, out = {}; let k = 0;
    const W = new T.Vector3(), J = { knee: (s) => rig.parts.legs[s].kn, elbow: (s) => rig.parts.arms[s].el, ankle: (s) => rig.parts.legs[s].foot };
    for (let q = 0; q < 8; q++) for (const sg of [-1, 1]) for (const offIn of [0, t.hw - 0.8]) for (const mode of ['lean', 'save', 'leg']) {
      const i = 2 + Math.floor((N - 4) * (q + 0.5) / 8), off = sg * offIn, save = mode === 'save' ? 1 : 0, leg = mode === 'leg', top = leg ? 0.42 : ml;
      const x = t.px[i] + t.nx[i] * off, z = t.pz[i] + t.nz[i] * off, j = (i + 1) % t.n;
      Object.assign(b, { x, z, y: t.roadY(x, z, i), idx: i, yaw: Math.atan2(t.pz[j] - t.pz[i], t.px[j] - t.px[i]), speed: leg ? 22 : 30, steer: 0, brake: leg ? 0.6 : 0, rearBrake: 0, throttle: leg ? 0 : 0.3,
        fb: 0, pitch: 0, slope: (t.py[j] - t.py[i]) / t.ds, slipAngle: 0, saveK: save, surf: AX.SURF.ROAD, suspF: 0, suspR: 0, airF: false, airR: false, aLong: 0, crashed: false, riderOn: false });
      const hist = {};
      for (let f = 0; f < 30 + 45 + 20 + 45; f++) {
        const v = f < 30 ? 0 : f < 75 ? (f - 30) / 45 : f < 95 ? 1 : 1 - (f - 95) / 45, u = v * v * (3 - 2 * v);      // (eased: a lean that starts and stops with a corner in it kicks every joint by itself)
        Object.assign(b, { lean: sg * top * u, hang: sg * (leg ? 0.4 : 1) * u, hangIn: (leg ? 0.4 : 1) * u });
        Object.assign(vis, leg ? { dgRolled: true, dgOn: true, dgAmt: 1, dgSide: sg } : { dgRolled: false, dgOn: false, dgSide: 0 });
        AX.Models.syncBike(vis, b, 1 / 60, (k++) / 60); vis.root.updateMatrixWorld(true);
        for (const nm in J) for (let s = 0; s < 2; s++) {
          const key = nm + s, H = hist[key] || (hist[key] = []); J[nm](s).getWorldPosition(W); vis.root.worldToLocal(W); H.push([W.x * sc, W.y * sc, W.z * sc]);
          const n = H.length, at = () => ({ s: +(i * t.ds).toFixed(0), mode, sg, off: +off.toFixed(1), frame: f - 1 }); if (f < 22 || n < 3) continue;
          const [p0, p1, p2] = [H[n - 3], H[n - 2], H[n - 1]], d1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], d2 = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]], r = out[nm] || (out[nm] = { d: 0, a: 0 });
          const dl = Math.hypot(...d2); if (dl > r.d) { r.d = dl; r.dAt = at(); }
          if (n >= 4) { const pm = H[n - 4], d0 = [p0[0] - pm[0], p0[1] - pm[1], p0[2] - pm[2]], ea = [d1[0] - d0[0], d1[1] - d0[1], d1[2] - d0[2]], eb = [d1[0] - d2[0], d1[1] - d2[1], d1[2] - d2[2]], a = ea[0] * eb[0] + ea[1] * eb[1] + ea[2] * eb[2] > 0 ? Math.min(Math.hypot(...ea), Math.hypot(...eb)) : 0; if (a > r.a) { r.a = a; r.aAt = at(); } }
        }
      }
    }
    return out;
  };
  return parts.length; })()`;

async function run(pair, port) {
  const [track, bike] = pair.split(':'), dbg = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-rg-'));
  const ch = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + prof, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--no-first-run', '--window-size=640,360', 'about:blank'], { stdio: 'ignore' });
  try {
    let tgt; for (let k = 0; k < 60 && !tgt; k++) { await sleep(300); try { tgt = (await (await fetch('http://127.0.0.1:' + dbg + '/json')).json()).find((t) => t.type === 'page'); } catch (e) { /* not up yet */ } }
    if (!tgt) throw new Error('no Chrome');
    const ws = new WebSocket(tgt.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
    let id = 0; const pend = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600)); return r.result.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    // the sound off before anything of the game runs
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { const o = JSON.parse(localStorage.getItem('apex3_settings') || '{}'); Object.assign(o, { vol: 0, lang: 'de', quality: 'high', bike: '${bike}', cam: 'chase', mode: 'tt', track: '${track}', sky: 'violet', assist: 'sport' }); localStorage.setItem('apex3_settings', JSON.stringify(o)); } catch (e) {}` });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/index.html' });
    let up = false; for (let k = 0; k < 600 && !up; k++) { await sleep(1000); try { up = await ev('!!(window.APEX && APEX.state === "menu" && APEX.world)'); } catch (e) { /* loading */ } }
    if (!up) throw new Error('the game did not load');
    const set = JSON.parse(await ev('JSON.stringify({ vol: APEX._settings.vol, track: APEX.track && APEX.track.id, bike: APEX._settings.bike })'));
    if (set.vol !== 0 || set.track !== track) throw new Error('settings not taken: ' + JSON.stringify(set));
    await ev('(() => { const G = APEX; G._manual = true; G._noRender = true; G._ui.startFromMenu(); })()');
    for (let k = 0; k < 300; k++) { await sleep(500); if (await ev('APEX.state === "countdown" || APEX.state === "race"')) break; }
    await ev('(() => { const G = APEX; G.ai[0] = new AX.AIRider(G.player, G.track, 0.97, 5); G.ai[0].react = 0; G.player.assist = AX.ASSISTS.ai; G.lightsT = G.goT - 0.02; })()');
    await ev(SETUP);
    // one lap (or to the end of an open road): frames as the game draws them, 60 Hz, the probe every second one
    for (let k = 0; k < 600; k++) {
      const st = await ev('(() => { const G = APEX; for (let q = 0; q < 60; q++) { window.__rgT = (window.__rgT || performance.now()) + 16.7; G._r.frame(window.__rgT); if (q % 2 === 0) __rgProbe(__rg); } return { lap: G.player.lap, st: G.state }; })()');
      if (st.lap > 1 || (st.st !== 'race' && st.st !== 'countdown')) break;
    }
    await ev('__rgSweep()');
    const ramp = await ev('__rgRamp()');
    const res = JSON.parse(await ev('JSON.stringify({ ride: __rg, sweep: __rgSweepRes })')); res.ramp = ramp; ws.close(); return { pair, res };
  } finally { ch.kill('SIGKILL'); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* in use */ } }
}

const port = 8700 + Math.floor(Math.random() * 200), srv = spawn('python3', [path.join(ROOT, 'serve.py'), String(port)], { stdio: 'ignore' });
let bad = 0;
try {
  for (let k = 0; k < 40; k++) { await sleep(250); try { await fetch('http://127.0.0.1:' + port + '/index.html'); break; } catch (e) { /* starting */ } }
  const out = []; const queue = PAIRS.slice();
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const p = queue.shift(); try { out.push(await run(p, port)); } catch (e) { out.push({ pair: p, err: e.message }); } } }));
  out.sort((a, b) => PAIRS.indexOf(a.pair) - PAIRS.indexOf(b.pair));
  const cm = (v) => (v * 100).toFixed(1) + ' cm';
  for (const { pair, res: R, err } of out) {
    if (err) { bad++; console.log('FAIL ' + pair + ': ' + err); continue; }
    const tol = pair.startsWith('pass:') ? TOL_PASS : TOL;
    for (const [what, res] of [['ride', R.ride], ['lean-limit sweep', R.sweep]]) {
      const rider = Object.entries(res.parts).filter(([k]) => k.startsWith('rider')).sort((a, b) => b[1].max - a[1].max), worst = rider[0];
      const touch = (k) => (k.n ? cm(k.sum / k.n) + ' into it on the mean (' + cm(k.min) + ' ... ' + cm(k.max) + ')' : '-');
      const okDeep = !worst || worst[1].max <= tol, okTouch = [res.kneeDown, res.elbowDown, res.footDown].every((k) => !k.n || Math.abs(k.sum / k.n) <= TOUCH);
      if (!okDeep || !okTouch) bad++;
      console.log((okDeep && okTouch ? 'ok   ' : 'FAIL ') + pair + ' ' + what + ' (' + res.frames + ' poses): deepest rider part ' + (worst ? worst[0] + ' ' + cm(worst[1].max) + ' into the ground ' + JSON.stringify(worst[1].at) + ' (max ' + cm(tol) + ')' : '-') +
        '; knee slider down ' + res.kneeDown.n + 'x, ' + touch(res.kneeDown) + '; elbow down ' + res.elbowDown.n + 'x, ' + touch(res.elbowDown) + '; boot down ' + res.footDown.n + 'x, ' + touch(res.footDown));
      for (const [k, r] of rider.slice(1, 4)) console.log('       ' + k + ' ' + cm(r.max) + ' ' + JSON.stringify(r.at));
      const bk = res.parts['bike (all parts)']; if (bk) console.log('       (bike, not judged: ' + cm(bk.max) + ' ' + JSON.stringify(bk.at) + ')');
    }
    const okRamp = Object.values(R.ramp).every((r) => r.a <= JUMP); if (!okRamp) bad++;
    console.log((okRamp ? 'ok   ' : 'FAIL ') + pair + ' lean ramp at 60 Hz: ' + Object.entries(R.ramp).map(([n, r]) => n + ' moves at most ' + cm(r.d) + ' a frame ' + JSON.stringify(r.dAt) + ', kick at most ' + cm(r.a) + ' ' + JSON.stringify(r.aAt)).join('; ') + ' (max kick ' + cm(JUMP) + ')');
  }
} finally { srv.kill(); }
console.log(bad ? bad + ' run(s) with the rider in the ground' : 'all ok');
process.exit(bad ? 1 : 0);
