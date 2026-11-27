/* APEX: the rider never goes into the ground you see (Task 12: "der Fahrer versinkt bei voller Schräglage teilweise im Boden").
   The real game in headless Chrome (sound off: vol 0 before the page loads, and --mute-audio): the AI rides a lap of each track on each
   bike; every second frame every drawn vertex of the rider (the limbs and joints of AX.RiderBatch, the torso, the helmet, the boots
   and the knee sliders) lower than 25 cm over the road is put against the surface drawn under it - the road ribbons (psRoad,
   psRoadPartner), the edge skirt, the ground meshes and the fine ground (world.surf), triangle by triangle.
     node tools/circuit/rider_ground.check.mjs [track:bike ...]      (default: the four circuits and the pass, two bikes on Capo Vento)
   Fails if a part of the rider lies more than TOL inside that surface, or if a knee slider that is down (rig.kneeDown) does not
   touch it (its mean over the lap more than TOUCH from it). The bike itself is listed, not judged (its tyres sit 1.4 cm into the
   ribbon by design: the bike stands on the road's height + 6 mm, the ribbon is drawn 2 cm over it; the exhaust's flame is left out).
   The pass's ribbon is one quad from barrier to barrier (js/passstyle.js): it parts from the road's height by up to 1 cm in its
   hairpins, and the knee slider, which touches the road's height + 2 cm, goes that far into it there - hence TOL 1.2 cm.
   Needs python3 (serve.py) and Chrome: CHROME=<path>, else the usual place on macOS or /usr/bin/google-chrome. Runs 3 at a time. */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOL = 0.012, TOUCH = 0.005;      // [m]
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
  const vis = G.vis[0], rig = vis.rider, RB = AX.RiderBatch, parts = [], M = new T.Matrix4(), name = new Map();
  rig.parts.arms.forEach((A, s) => { name.set(A.el, 'elbow'); name.set(A.sh, 'shoulder'); });
  rig.parts.legs.forEach((Lg, s) => { name.set(Lg.kn, 'knee'); name.set(Lg.hip, 'hip'); });
  const arr = (pa) => { const a = new Float32Array(pa.count * 3); for (let q = 0; q < pa.count; q++) { a[q * 3] = pa.getX(q); a[q * 3 + 1] = pa.getY(q); a[q * 3 + 2] = pa.getZ(q); } return a; };
  for (const e of RB.entries) if (e.owner === vis) parts.push({ lab: 'rider ' + (name.get(e.mesh) || e.key.replace(/^rider:/, '')), P: arr(RB.geos[e.key].attributes.position), mat: () => (e.scale ? M.multiplyMatrices(e.mesh.matrixWorld, e.scale) : M.copy(e.mesh.matrixWorld)), o: null });
  const seen = new Set(RB.entries.filter((e) => e.owner === vis).map((e) => e.mesh));
  const walk = (root, tag) => root.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || seen.has(o) || o.userData.rb || !o.geometry || !o.geometry.attributes.position || (tag === 'bike' && o.material && o.material.isShaderMaterial)) return; seen.add(o);      // (not the exhaust's flame and glow)
    parts.push({ lab: tag + (o === rig.torso ? ' torso' : tag === 'bike' ? ' (all parts)' : ' ' + (o.name || 'helmet')), P: arr(o.geometry.attributes.position), mat: () => M.copy(o.matrixWorld), o }); });
  walk(rig.group, 'rider'); walk(vis.root, 'bike');
  const res = window.__rg = { frames: 0, parts: {}, kneeDown: { n: 0, sum: 0, min: 1e9, max: -1e9 } };
  window.__rgProbe = () => {
    const b = G.player, t = b.track; if (b.crashed || G.state !== 'race') return; const base = t.roadY(b.x, b.z, b.idx); res.frames++; let knee = -1e9;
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
      const r = res.parts[q.lab] || (res.parts[q.lab] = { max: -1e9, over: 0, frames: 0 }); r.frames++; if (worst > ${TOL}) r.over++;
      if (worst > r.max) { const j = t.nearest(wx, wz, b.idx); r.max = worst; r.at = { s: +(b.idx * t.ds).toFixed(1), lat: +t.lateral(j, wx, wz).toFixed(2), lean: +(Math.abs(b.lean) * 57.3).toFixed(1), surf: wk }; }
    }
    if ((rig.kneeDown[0] || rig.kneeDown[1]) && knee > -1e8) { const k = res.kneeDown; k.n++; k.sum += knee; k.min = Math.min(k.min, knee); k.max = Math.max(k.max, knee); }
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
      const st = await ev('(() => { const G = APEX; for (let q = 0; q < 60; q++) { window.__rgT = (window.__rgT || performance.now()) + 16.7; G._r.frame(window.__rgT); if (q % 2 === 0) __rgProbe(); } return { lap: G.player.lap, st: G.state }; })()');
      if (st.lap > 1 || (st.st !== 'race' && st.st !== 'countdown')) break;
    }
    const res = JSON.parse(await ev('JSON.stringify(__rg)')); ws.close(); return { pair, res };
  } finally { ch.kill('SIGKILL'); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* in use */ } }
}

const port = 8700 + Math.floor(Math.random() * 200), srv = spawn('python3', [path.join(ROOT, 'serve.py'), String(port)], { stdio: 'ignore' });
let bad = 0;
try {
  for (let k = 0; k < 40; k++) { await sleep(250); try { await fetch('http://127.0.0.1:' + port + '/index.html'); break; } catch (e) { /* starting */ } }
  const out = []; const queue = PAIRS.slice();
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const p = queue.shift(); try { out.push(await run(p, port)); } catch (e) { out.push({ pair: p, err: e.message }); } } }));
  out.sort((a, b) => PAIRS.indexOf(a.pair) - PAIRS.indexOf(b.pair));
  for (const { pair, res, err } of out) {
    if (err) { bad++; console.log('FAIL ' + pair + ': ' + err); continue; }
    const rider = Object.entries(res.parts).filter(([k]) => k.startsWith('rider')).sort((a, b) => b[1].max - a[1].max), worst = rider[0];
    const kd = res.kneeDown, kMean = kd.n ? kd.sum / kd.n : 0, okDeep = !worst || worst[1].max <= TOL, okTouch = !kd.n || Math.abs(kMean) <= TOUCH;
    if (!okDeep || !okTouch) bad++;
    const cm = (v) => (v * 100).toFixed(1) + ' cm';
    console.log((okDeep && okTouch ? 'ok   ' : 'FAIL ') + pair + ' (' + res.frames + ' frames): deepest rider part ' + (worst ? worst[0] + ' ' + cm(worst[1].max) + ' into the ground ' + JSON.stringify(worst[1].at) + ', ' + worst[1].over + ' frames over ' + cm(TOL) : '-') +
      '; knee slider down in ' + kd.n + ' frames, ' + (kd.n ? cm(kMean) + ' into it on the mean (' + cm(kd.min) + ' ... ' + cm(kd.max) + ')' : '-'));
    for (const [k, r] of rider.slice(1, 5)) console.log('       ' + k + ' ' + cm(r.max) + ' ' + JSON.stringify(r.at));
    const bk = res.parts['bike (all parts)']; if (bk) console.log('       (bike, not judged: ' + cm(bk.max) + ' ' + JSON.stringify(bk.at) + ')');
  }
} finally { srv.kill(); }
console.log(bad ? bad + ' run(s) with the rider in the ground' : 'all ok');
process.exit(bad ? 1 : 0);
