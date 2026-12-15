/**
 * @fileoverview APEX physics tests: shared helpers. Runs in Node, no browser.
 *
 * An "engine" is how a bike is built and put on the road; the manoeuvres only
 * talk to this small interface. There is one, 'alt' (js/physics.js); a second
 * one can be added next to it to compare (see git history up to f265356).
 */
'use strict';
const path = require('path');
const crypto = require('crypto');
const JS = path.resolve(__dirname, '../../js');
const load = (f) => require(path.join(JS, f));
// oldtracks.js: the old circuits (the reference rides the Kiefernring).
load('core.js');
load('track.js');
require('./oldtracks.js');
const AX = globalThis.AX;
for (const f of ['input.js', 'race.js', 'physics.js', 'ai.js']) {
  try {
    load(f);
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e;
  }
}
// Seeded: the old physics rolls a die for the crash side when upright.
Math.random = AX.RNG(12345);

/**
 * A flat, grippy plane with a straight road along +x (20 km, a point every
 * metre), wide open on both sides. The road matters to the keyboard steering
 * assist, which looks at the road ahead.
 * @return {!Object} A stand-in for AX.Track.
 */
function flatTrack() {
  const N = 20000;
  const big = new Float64Array(N).fill(1e9);
  const zero = new Float64Array(N);
  const one = new Float64Array(N).fill(1);
  const px = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    px[i] = i;
  }
  const cl = (i) => (i < 0 ? 0 : i > N - 1 ? N - 1 : i);
  return {
    n: N,
    ds: 1,
    length: 1e12,
    hw: 1e9,
    open: false,
    flat: true,
    px,
    pz: zero,
    py: null,
    nx: zero,
    nz: one,
    tx: one,
    tz: zero,
    yaw: zero,
    lk: zero,
    ld: zero,
    bar: [big, big],
    barType: [zero, zero],
    gr: null,
    kerbW: 0,
    wr: cl,
    nearest: (x) => cl(Math.round(x)),
    lateral: (i, x, z) => z,
    along: (i, x) => x - i,
    surfaceAt: () => 0,
    heightAt: () => 0,
    gridSlot: () => [0, 0, 0, 0],
  };
}
const tracks = {};
/**
 * The track by id, built once and cached; 'flat' is the flat test plane.
 * @param {string} id Track id, or 'flat'.
 * @return {!Object} The track (an AX.Track or the flat stand-in).
 */
function track(id) {
  if (!tracks[id]) tracks[id] = id === 'flat' ? flatTrack() : new AX.Track(id);
  return tracks[id];
}

/**
 * The engines by name: make(specId, trk, assist) builds a player bike,
 * spawn(b, v) puts it on the flat plane, kick(b, dv) pushes it sideways.
 * @type {!Object<string, !Object>}
 */
const ENGINES = {
  alt: {
    make(specId, trk, assist) {
      return new AX.Bike(
          AX.BIKES[specId], trk,
          {assist: AX.ASSISTS[assist || 'sport'], isPlayer: true});
    },
    // Puts the bike on the flat plane, rolling straight at v [m/s] in a
    // fitting gear.
    spawn(b, v) {
      b.reset(0, 0, 0, 0);
      b.vx = v;
      b.speed = v;
      b.vf = v;
      b.gear = 0;
      const g = b.spec.gears;
      while (b.gear < g.length - 1 && v > g[b.gear] * 0.8) {
        b.gear++;
      }
    },
    // A sideways push of dv [m/s], across the heading (+z at yaw 0).
    kick(b, dv) {
      b.vx += -Math.sin(b.yaw) * dv;
      b.vz += Math.cos(b.yaw) * dv;
    },
  },
};

/** Neutral inputs; a script's inputs are laid over these every step. */
const BASE = {
  steer: 0,
  throttle: 0,
  brake: 0,
  rearBrake: 0,
  analog: true,
  steerAnalog: true,
  bodyX: 0,
  bodyY: 0,
};
/** The physics step [s]. */
const H = 1 / 120;
/** Degrees per radian. */
const DEG = 180 / Math.PI;

/**
 * Runs one bike for o.T seconds and records a trace of every step.
 * @param {string} engine Engine name in ENGINES ('alt').
 * @param {string} specId Bike id in AX.BIKES.
 * @param {!Object} o Options: T [s]; track (default 'flat': spawned rolling at
 *     v0 [m/s], else placed on grid slot 0); assist (default 'sport');
 *     script(t, bike, engine) returns the inputs for this step (laid over
 *     BASE); through: keep running after a crash.
 * @return {!Object} {b, tr, crash}: the bike, the trace (one entry per step)
 *     and the first crash as {type, t}, or null.
 */
function run(engine, specId, o) {
  const E = ENGINES[engine];
  const trk = track(o.track || 'flat');
  const b = E.make(specId, trk, o.assist);
  if (o.track && o.track !== 'flat') {
    b.placeOnGrid(0);
  } else {
    E.spawn(b, o.v0 || 0);
  }
  const n = Math.round(o.T / H);
  const tr = [];
  const inp = {};
  let crash = null;
  for (let i = 0; i < n; i++) {
    const t = i * H;
    Object.assign(inp, BASE, o.script ? o.script(t, b, E) : null);
    b.step(H, inp);
    tr.push({
      t,
      x: b.x,
      z: b.z,
      yaw: b.yaw,
      v: b.speed,
      vf: b.vf,
      lean: b.lean,
      pitch: b.pitch,
      sa: b.slipAngle,
      om: b.omega,
      aL: b.aLong,
      gear: b.gear,
      rpm: b.rpm,
      steer: b.steer,
    });
    if (b.crashed && !crash) {
      crash = {type: b.crashType, t: +t.toFixed(3)};
      if (!o.through) break;
    }
  }
  return {b, tr, crash};
}
/**
 * A short fingerprint of a trace (position, yaw, lean, pitch, speed per step),
 * to see whether a change moved the physics at all.
 * @param {!Array<!Object>} tr A trace from run().
 * @return {string} The first 16 hex digits of its SHA-1.
 */
function hash(tr) {
  const a = new Float64Array(tr.length * 6);
  let k = 0;
  for (const e of tr) {
    a[k++] = e.x;
    a[k++] = e.z;
    a[k++] = e.yaw;
    a[k++] = e.lean;
    a[k++] = e.pitch;
    a[k++] = e.v;
  }
  return crypto.createHash('sha1')
      .update(Buffer.from(a.buffer))
      .digest('hex')
      .slice(0, 16);
}
/**
 * Rounds for printing.
 * @param {?number} x The value.
 * @param {number=} d Decimals (default 2).
 * @return {?number} The rounded value, or null when x is missing or not finite.
 */
const r = (x, d) =>
    (x == null || !isFinite(x) ? null : +x.toFixed(d == null ? 2 : d));
/**
 * @param {!Array<!Object>} tr A trace.
 * @param {function(!Object): boolean} f The test per step.
 * @return {?number} The time [s] of the first step that passes, or null.
 */
const firstT = (tr, f) => {
  const e = tr.find(f);
  return e ? e.t : null;
};
/**
 * @param {!Array<!Object>} tr A trace.
 * @param {function(!Object): number} f The value per step.
 * @return {number} Its largest value over the trace (-Infinity if empty).
 */
const max = (tr, f) => tr.reduce((m, e) => Math.max(m, f(e)), -Infinity);
/**
 * @param {!Array<!Object>} tr A trace.
 * @param {function(!Object): number} f The value per step.
 * @return {number} Its smallest value over the trace (Infinity if empty).
 */
const min = (tr, f) => tr.reduce((m, e) => Math.min(m, f(e)), Infinity);
/**
 * Counts how often a value changes sign (a weave), ignoring values within eps
 * of zero.
 * @param {!Array<!Object>} tr A trace.
 * @param {function(!Object): number} f The value per step.
 * @param {number} eps Values smaller than this count as zero.
 * @param {number=} t0 Start counting at this time [s] (default 0).
 * @return {number} The number of sign changes.
 */
function signChanges(tr, f, eps, t0) {
  let n = 0;
  let prev = 0;
  for (const e of tr) {
    if (e.t < (t0 || 0)) continue;
    const v = f(e);
    const s = Math.abs(v) < eps ? 0 : Math.sign(v);
    if (s && prev && s !== prev) n++;
    if (s) prev = s;
  }
  return n;
}

module.exports = {
  AX,
  ENGINES,
  BASE,
  H,
  DEG,
  track,
  run,
  hash,
  r,
  firstT,
  max,
  min,
  signChanges,
};
