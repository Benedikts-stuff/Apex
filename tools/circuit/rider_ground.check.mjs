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
   Then the lean ramp (__rgRamp: no joint jumps over 1-3 frames, JUMP) and the same ramp paused mid-swell (__rgPause: syncBike with
   dt 0, as a paused game calls it - no joint moves while paused, HELD, and the swell goes on from there without a kick, JUMP).
   Needs python3 (serve.py) and Chrome: CHROME=<path>, else the usual place on macOS or /usr/bin/google-chrome. Runs 3 at a time. */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOL = 0.005, TOL_PASS = 0.012, TOUCH = 0.005, JUMP = 0.015, HELD = 0.0001;      // [m] (JUMP: a jump over 1-3 frames, kickOf; a contact made or let go at a quick lean scores up to ~1.1 cm; HELD: what a joint may move while the game is paused)
const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--')), PAIRS = ARGS.length ? ARGS : ['capovento:duetto', 'capovento:corsa', 'mesaroja:duetto', 'waldring:duetto', 'waldmoto:supermoto', 'pass:duetto'];
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* the kick (see __rgRamp): has a joint jumped - over one, two or three frames (m)? Its path before frame f (the parabola through its
   positions at f - 4, f - 2 and f) and its path after f + m (through f + m, f + m + 2, f + m + 4) are carried into the m frames
   between (and so are the straight lines through the two frames on either side of the gap); the kick is how close they come there. A joint whose move only changes - it lands on the road, leaves it, turns
   round, swells, speeds up as it slides - has the two meet in between: about 0. A jump of S puts them S apart, whatever the drift.
   From frame `from` on (the pose has settled). Returns { kick, m, frame } */
function kickOf(P, from) {
  const n = P.length / 3, at = (f, c) => P[f * 3 + c]; let best = { kick: 0, m: 1, frame: -1 };
  for (const m of [1, 2, 3]) for (let f = from + 4; f + m + 4 < n; f++) {
    let close = 1e9, near = 1e9;
    for (let t = 0; t <= m + 1e-9; t += 0.25) {
      let d2 = 0, e2 = 0;
      for (let c = 0; c < 3; c++) {
        const b0 = at(f, c), b2 = at(f - 2, c), b4 = at(f - 4, c), vb = (3 * b0 - 4 * b2 + b4) / 4, ab = (b0 - 2 * b2 + b4) / 4;
        const a0 = at(f + m, c), a2 = at(f + m + 2, c), a4 = at(f + m + 4, c), va = (-3 * a0 + 4 * a2 - a4) / 4, aa = (a0 - 2 * a2 + a4) / 4, u = t - m;
        d2 += (b0 + vb * t + ab * t * t / 2 - (a0 + va * u + aa * u * u / 2)) ** 2;
        e2 += (b0 + (b0 - at(f - 1, c)) * t - (a0 + (at(f + m + 1, c) - a0) * u)) ** 2;      // (and the straight lines through the frames right at the gap)
      }
      close = Math.min(close, Math.sqrt(d2)); near = Math.min(near, Math.sqrt(e2));
    }
    close = Math.min(close, near);      // (a jump shows in both; a contact a frame or two beyond the gap spoils only the wider one)
    if (close > best.kick) best = { kick: close, m, frame: f };
  }
  return best;
}
const moveOf = (P, from) => { let d = 0; for (let f = from + 1; f < P.length / 3; f++) d = Math.max(d, Math.hypot(P[f * 3] - P[f * 3 - 3], P[f * 3 + 1] - P[f * 3 - 2], P[f * 3 + 2] - P[f * 3 - 1])); return d; };
/* self-test of the kick on made-up paths (140 frames): a jump of 3 or 10 cm over 1, 2 or 3 frames, alone or on a drift of 5 cm a
   frame, must be caught; the lean ramp's own shapes must not - an eased swell of 30 cm over 15 frames (the eased reach), an eased
   ramp of 1 m over 45 frames, a move that turns round or stops at once (a joint landing on the road), a joint set off by a contact
   (0.9 to 4 cm a frame at once, then slowing: the knee as the dangling leg's knee meets the road), and a knee sliding out ever
   faster as the bike comes up (the hold on the road goes as 1 / sin lean) that then lifts off */
function selfTest() {
  const path = (fn) => { const P = []; for (let f = 0; f < 140; f++) P.push(fn(f), 0, 0); return P; };
  const vel = (vs) => { const P = []; let x = [0, 0, 0]; for (let f = 0; f < 140; f++) { const v = vs(f); x = x.map((q, i) => q + v[i]); P.push(...x); } return P; };
  const step = (f0, len, S) => (f) => S * Math.min(1, Math.max(0, (f - f0 + 1) / len));      // (len moves of S / len each, the first one into frame f0)
  const ease = (f0, len, S) => (f) => { const v = Math.min(1, Math.max(0, (f - f0) / len)); return S * v * v * (3 - 2 * v); };
  const cases = [];
  for (const S of [0.03, 0.1]) for (const len of [1, 2, 3]) for (const drift of [0, 0.05]) cases.push([S * 100 + ' cm jump over ' + len + ' frame(s)' + (drift ? ' on a 5 cm/frame drift' : ''), path((f) => step(60, len, S)(f) + drift * f), true]);
  cases.push(['eased swell 30 cm over 15 frames', path(ease(50, 15, 0.3)), false], ['eased ramp 1 m over 45 frames', path(ease(30, 45, 1)), false],
    ['turns round at once, 4 cm a frame', path((f) => f < 70 ? 0.04 * f : 0.04 * 70 - 0.04 * (f - 70)), false], ['lands and stops, 4 cm a frame', path((f) => 0.04 * Math.min(f, 70)), false],
    ['set off by a contact', vel((f) => [f < 57 ? 0.009 : 0.0405 * Math.pow(0.85, f - 57), 0, 0]), false],
    ['slides out ever faster, then lifts off', vel((f) => f < 112 ? [0, 0, 0.0094 * Math.pow(1.13, f - 102)] : f === 112 ? [0, 0.0184, 0.0202] : [0, 0.038, 0]), false]);
  let ok = true; const lines = [];
  for (const [name, P, want] of cases) { const k = kickOf(P, 22), hit = k.kick > JUMP; if (hit !== want) ok = false; lines.push((hit === want ? 'ok   ' : 'FAIL ') + 'self-test: ' + name + ': kick ' + (k.kick * 100).toFixed(1) + ' cm (scale ' + k.m + ')' + (want ? ', caught' : ', passes')); }
  return { ok, lines };
}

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
     (knee, elbow, ankle - against the bike, not leaned with it: in its root's frame, in metres) the positions, frame by frame; the
     check (kickOf, in node) finds the largest move in one frame and the largest jump over one, two or three frames */
  window.__rgRamp = () => {
    const b = G.player, t = b.track, ml = (b.spec.maxLean + 9) * Math.PI / 180, N = t.open ? t.n - 1 : t.n, sc = vis.scale || 1, out = []; let k = 0;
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
        for (const nm in J) for (let s = 0; s < 2; s++) { const key = nm + s, H = hist[key] || (hist[key] = []); J[nm](s).getWorldPosition(W); vis.root.worldToLocal(W); H.push(+(W.x * sc).toFixed(5), +(W.y * sc).toFixed(5), +(W.z * sc).toFixed(5)); }
      }
      out.push({ at: { s: +(i * t.ds).toFixed(0), mode, sg, off: +off.toFixed(1) }, hist });
    }
    return out;
  };
  /* the pause (js/game.js: a paused frame calls syncBike with dt 0): the same lean ramp on the inside line, paused for 6 frames at
     9 points of it - as the lean comes, at the top, as it goes - while knees and elbows are on their way. Per run: how far a joint
     moved while paused (against the frame before: it must stand still - it used to jump to the end of its swell), how fast the
     reach was moving as the pause came (rig.rw: it was under way), and the joints' path with the paused frames left out (it must go
     on as if there had been no pause: no kick) */
  window.__rgPause = () => {
    const b = G.player, t = b.track, ml = (b.spec.maxLean + 9) * Math.PI / 180, N = t.open ? t.n - 1 : t.n, sc = vis.scale || 1, out = []; let k = 0;
    const W = new T.Vector3(), J = { knee: (s) => rig.parts.legs[s].kn, elbow: (s) => rig.parts.arms[s].el, ankle: (s) => rig.parts.legs[s].foot };
    const PAUSE = new Set([50, 58, 64, 70, 76, 84, 100, 110, 120]), PN = 6;
    const grab = () => { vis.root.updateMatrixWorld(true); const o = {}; for (const nm in J) for (let s = 0; s < 2; s++) { J[nm](s).getWorldPosition(W); vis.root.worldToLocal(W); o[nm + s] = [W.x * sc, W.y * sc, W.z * sc]; } return o; };
    for (let q = 0; q < 8; q++) for (const sg of [-1, 1]) for (const mode of ['lean', 'save', 'leg']) {
      const i = 2 + Math.floor((N - 4) * (q + 0.5) / 8), off = sg * (t.hw - 0.8), save = mode === 'save' ? 1 : 0, leg = mode === 'leg', top = leg ? 0.42 : ml;
      const x = t.px[i] + t.nx[i] * off, z = t.pz[i] + t.nz[i] * off, j = (i + 1) % t.n;
      Object.assign(b, { x, z, y: t.roadY(x, z, i), idx: i, yaw: Math.atan2(t.pz[j] - t.pz[i], t.px[j] - t.px[i]), speed: leg ? 22 : 30, steer: 0, brake: leg ? 0.6 : 0, rearBrake: 0, throttle: leg ? 0 : 0.3,
        fb: 0, pitch: 0, slope: (t.py[j] - t.py[i]) / t.ds, slipAngle: 0, saveK: save, surf: AX.SURF.ROAD, suspF: 0, suspR: 0, airF: false, airR: false, aLong: 0, crashed: false, riderOn: false });
      const hist = {}; let last = null, held = 0, heldAt = null, speed = 0;
      for (let f = 0; f < 30 + 45 + 20 + 45; f++) {
        if (PAUSE.has(f) && last) {
          for (const key in rig.rw || {}) speed = Math.max(speed, Math.abs(rig.rw[key][1]));
          for (let p = 0; p < PN; p++) {
            AX.Models.syncBike(vis, b, 0, k / 60); const now = grab();
            for (const key in now) { const d = Math.hypot(now[key][0] - last[key][0], now[key][1] - last[key][1], now[key][2] - last[key][2]); if (d > held) { held = d; heldAt = { joint: key, frame: f, paused: p + 1 }; } }
          }
        }
        const v = f < 30 ? 0 : f < 75 ? (f - 30) / 45 : f < 95 ? 1 : 1 - (f - 95) / 45, u = v * v * (3 - 2 * v);
        Object.assign(b, { lean: sg * top * u, hang: sg * (leg ? 0.4 : 1) * u, hangIn: (leg ? 0.4 : 1) * u });
        Object.assign(vis, leg ? { dgRolled: true, dgOn: true, dgAmt: 1, dgSide: sg } : { dgRolled: false, dgOn: false, dgSide: 0 });
        AX.Models.syncBike(vis, b, 1 / 60, (k++) / 60); last = grab();
        for (const key in last) { const H = hist[key] || (hist[key] = []); H.push(+last[key][0].toFixed(5), +last[key][1].toFixed(5), +last[key][2].toFixed(5)); }
      }
      out.push({ at: { s: +(i * t.ds).toFixed(0), mode, sg, off: +off.toFixed(1) }, hist, held, heldAt, speed });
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
    const ramp = await ev('__rgRamp()'), pause = await ev('__rgPause()');
    const res = JSON.parse(await ev('JSON.stringify({ ride: __rg, sweep: __rgSweepRes })')); res.ramp = ramp; res.pause = pause; ws.close(); return { pair, res };
  } finally { ch.kill('SIGKILL'); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* in use */ } }
}

const ST = selfTest(); ST.lines.forEach((l) => console.log(l)); if (!ST.ok) { console.log('the kick misses or flags what it should not: no runs'); process.exit(1); }
if (process.argv.includes('--self-test')) process.exit(0);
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
    const RM = {};
    for (const c of R.ramp) for (const key in c.hist) {
      const nm = key.slice(0, -1), k = kickOf(c.hist[key], 22), d = moveOf(c.hist[key], 22), r = RM[nm] || (RM[nm] = { kick: 0, d: 0 });
      if (k.kick > r.kick) { r.kick = k.kick; r.at = { ...c.at, side: +key.slice(-1), frame: k.frame, scale: k.m }; r.P = c.hist[key]; }
      if (d > r.d) { r.d = d; r.dAt = { ...c.at, side: +key.slice(-1) }; }
    }
    const okRamp = Object.values(RM).every((r) => r.kick <= JUMP); if (!okRamp) bad++;
    if (process.env.RG_DUMP) for (const [n, r] of Object.entries(RM)) { const P = r.P, rows = []; for (let f = Math.max(1, r.at.frame - 6); f < Math.min(P.length / 3, r.at.frame + 10); f++) rows.push(f + ': ' + [0, 1, 2].map((q) => ((P[f * 3 + q] - P[f * 3 + q - 3]) * 100).toFixed(2)).join(' ')); console.log('  dump ' + n + ' ' + JSON.stringify(r.at) + '\n    ' + rows.join('\n    ')); }
    for (const r of Object.values(RM)) delete r.P;
    // the pause: nothing moves while paused, and the swell goes on from where it stood (the path without the paused frames: no kick)
    const PS = { held: 0, heldAt: null, kick: 0, kickAt: null, speed: 0 };
    for (const c of R.pause) {
      if (c.held > PS.held) { PS.held = c.held; PS.heldAt = { ...c.at, ...c.heldAt }; }
      PS.speed = Math.max(PS.speed, c.speed);
      for (const key in c.hist) { const k = kickOf(c.hist[key], 22); if (k.kick > PS.kick) { PS.kick = k.kick; PS.kickAt = { ...c.at, joint: key, frame: k.frame, scale: k.m }; } }
    }
    const okPause = PS.held <= HELD && PS.kick <= JUMP; if (!okPause) bad++;
    console.log((okPause ? 'ok   ' : 'FAIL ') + pair + ' paused mid-swell (' + R.pause.length + ' runs, 9 pauses of 6 frames each, the reach moving at up to ' + cm(PS.speed) + '/s as they came): moved while paused at most ' + (PS.held * 1000).toFixed(2) + ' mm ' + (PS.heldAt ? JSON.stringify(PS.heldAt) + ' ' : '') + '(max ' + (HELD * 1000).toFixed(1) + ' mm); going on, kick at most ' + cm(PS.kick) + ' ' + JSON.stringify(PS.kickAt) + ' (max ' + cm(JUMP) + ')');
    console.log((okRamp ? 'ok   ' : 'FAIL ') + pair + ' lean ramp at 60 Hz (' + R.ramp.length + ' runs): ' + Object.entries(RM).map(([n, r]) => n + ' moves at most ' + cm(r.d) + ' a frame, kick at most ' + cm(r.kick) + ' ' + JSON.stringify(r.at)).join('; ') + ' (max kick ' + cm(JUMP) + ', over 1, 2 or 3 frames)');
  }
} finally { srv.kill(); }
console.log(bad ? bad + ' run(s) with the rider in the ground' : 'all ok');
process.exit(bad ? 1 : 0);
