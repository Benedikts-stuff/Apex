/* APEX physics tests: shared helpers. Runs in Node, no browser.
   An "engine" is how a bike is built and put on the road; the manoeuvres only talk to this small interface,
   so the same catalogue runs on the old physics ('alt') and the new one ('neu'). */
'use strict';
const path = require('path');
const crypto = require('crypto');
const JS = path.resolve(__dirname, '../../js');
const load = (f) => require(path.join(JS, f));
load('core.js'); load('track.js');
const AX = globalThis.AX;
for (const f of ['input.js', 'race.js', 'physics.js', 'ai.js', 'phys/vec.js', 'phys/tyre.js', 'phys/drive.js', 'phys/body.js', 'phys/rider.js', 'data/tyres.js', 'data/bikes.js', 'data/riders.js', 'phys/bike.js']) { try { load(f); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } }
Math.random = AX.RNG(12345);            // the old physics rolls a die for the crash side when upright

/* a flat, grippy plane with a straight road along +x (20 km, a point every metre), wide open on both sides.
   The road matters to the keyboard steering assist, which looks at the road ahead. */
function flatTrack() {
  const N = 20000, big = new Float64Array(N).fill(1e9), zero = new Float64Array(N), one = new Float64Array(N).fill(1), px = new Float64Array(N);
  for (let i = 0; i < N; i++) px[i] = i;
  const cl = (i) => (i < 0 ? 0 : i > N - 1 ? N - 1 : i);
  return { n: N, ds: 1, length: 1e12, hw: 1e9, open: false, flat: true, px, pz: zero, py: null, nx: zero, nz: one, tx: one, tz: zero, yaw: zero, lk: zero, ld: zero,
    bar: [big, big], barType: [zero, zero], gr: null, kerbW: 0,
    wr: cl, nearest: (x) => cl(Math.round(x)), lateral: (i, x, z) => z, along: (i, x) => x - i, surfaceAt: () => 0, heightAt: () => 0, gridSlot: () => [0, 0, 0, 0] };
}
const tracks = {};
function track(id) { if (!tracks[id]) tracks[id] = id === 'flat' ? flatTrack() : new AX.Track(id); return tracks[id]; }

const ENGINES = {
  alt: {
    make(specId, trk, assist) { return new AX.Bike(AX.BIKES[specId], trk, { assist: AX.ASSISTS[assist || 'sport'], isPlayer: true }); },
    /* put the bike on the flat plane, rolling straight at v [m/s] in a fitting gear */
    spawn(b, v) { b.reset(0, 0, 0, 0); b.vx = v; b.speed = v; b.vf = v; b.gear = 0; const g = b.spec.gears; while (b.gear < g.length - 1 && v > g[b.gear] * 0.8) b.gear++; },
    kick(b, dv) { b.vx += -Math.sin(b.yaw) * dv; b.vz += Math.cos(b.yaw) * dv; }
  }
};
if (AX.Bike2) ENGINES.neu = {
  make(specId, trk, assist) { return new AX.Bike2(AX.BIKES[specId], trk, { assist: AX.ASSISTS[assist || 'sport'], isPlayer: true }); },
  spawn(b, v) { b.reset(0, 0, 0, 0); b.launch(v); },
  kick(b, dv) { b.kick(dv); }
};

const BASE = { steer: 0, throttle: 0, brake: 0, rearBrake: 0, analog: true, steerAnalog: true, bodyX: 0, bodyY: 0 };
const H = 1 / 120;
const DEG = 180 / Math.PI;

/* run one bike for T seconds. script(t, bike) returns the inputs for this step. Returns the trace (every step) and the crash, if any. */
function run(engine, specId, o) {
  const E = ENGINES[engine], trk = track(o.track || 'flat'), b = E.make(specId, trk, o.assist);
  if (o.track && o.track !== 'flat') b.placeOnGrid(0); else E.spawn(b, o.v0 || 0);
  const n = Math.round(o.T / H), tr = [], inp = {}; let crash = null;
  for (let i = 0; i < n; i++) {
    const t = i * H; Object.assign(inp, BASE, o.script ? o.script(t, b, E) : null);
    b.step(H, inp);
    tr.push({ t, x: b.x, z: b.z, yaw: b.yaw, v: b.speed, vf: b.vf, lean: b.lean, pitch: b.pitch, sa: b.slipAngle, om: b.omega, aL: b.aLong, gear: b.gear, rpm: b.rpm, steer: b.steer });
    if (b.crashed && !crash) { crash = { type: b.crashType, t: +t.toFixed(3) }; if (!o.through) break; }
  }
  return { b, tr, crash };
}
function hash(tr) {
  const a = new Float64Array(tr.length * 6); let k = 0;
  for (const e of tr) { a[k++] = e.x; a[k++] = e.z; a[k++] = e.yaw; a[k++] = e.lean; a[k++] = e.pitch; a[k++] = e.v; }
  return crypto.createHash('sha1').update(Buffer.from(a.buffer)).digest('hex').slice(0, 16);
}
const r = (x, d) => (x == null || !isFinite(x) ? null : +x.toFixed(d == null ? 2 : d));
const firstT = (tr, f) => { const e = tr.find(f); return e ? e.t : null; };
const max = (tr, f) => tr.reduce((m, e) => Math.max(m, f(e)), -Infinity);
const min = (tr, f) => tr.reduce((m, e) => Math.min(m, f(e)), Infinity);
function signChanges(tr, f, eps, t0) { let n = 0, prev = 0; for (const e of tr) { if (e.t < (t0 || 0)) continue; const v = f(e), s = Math.abs(v) < eps ? 0 : Math.sign(v); if (s && prev && s !== prev) n++; if (s) prev = s; } return n; }

module.exports = { AX, ENGINES, BASE, H, DEG, track, run, hash, r, firstT, max, min, signChanges };
