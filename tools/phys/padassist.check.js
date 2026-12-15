/**
 * @fileoverview Checks the steer assist (LENKHILFE) with a pad.
 *
 * With the assist on, the stick pushed into a bend leans the bike at least as
 * far as the road ahead needs. That floor grows in step with the stick's
 * travel up to 60 % of it (not over just the first quarter: the lean
 * jumped); more stick leans further, to full lean. Against the bend, on a
 * straight, released, or with the assist off, the stick alone sets the
 * lean. The keyboard's assist is untouched (guarded by the tools/phys/run.js
 * hashes).
 *
 *   1  Shaping: a fake bike in a steady 40 m bend at 50 km/h; the steer the
 *      stick ends up asking for.
 *   2  Riding: a lazy pad rider (the stick a fixed amount toward the bend, the
 *      throttle holding a speed) on real roads, with the assist on and off:
 *      how far it gets before it leaves the road.
 *
 * Usage:
 *     node tools/phys/padassist.check.js
 */
'use strict';
const assert = require('assert');
const L = require('./lib.js');
const AX = L.AX;
const KMH = 3.6;

// 1. A fake bike on a fake circular road (radius R [m], turning left: yaw
// grows), riding the middle of it at v [m/s].
function ringTrack(R) {
  const N = 4000;
  const ds = 1;
  const px = new Float64Array(N);
  const pz = new Float64Array(N);
  const nx = new Float64Array(N);
  const nz = new Float64Array(N);
  const yaw = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = i * ds / R;
    px[i] = R * Math.sin(a);
    pz[i] = R - R * Math.cos(a);
    yaw[i] = a;
    nx[i] = -Math.sin(a);
    nz[i] = Math.cos(a);
  }
  return {n: N, ds, px, pz, nx, nz, yaw, wr: (i) => ((i % N) + N) % N};
}
function shaped(st, on, o) {
  o = o || {};
  const R = 40;
  const v = o.v || 50 / KMH;
  const t = ringTrack(R);
  const i = 200;
  const a = i / R;
  const bk = {
    track: t,
    idx: i,
    d: 0,
    x: t.px[i],
    z: t.pz[i],
    yaw: a,
    vx: v * Math.cos(a),
    vz: v * Math.sin(a),
    speed: v,
    spec: AX.BIKES.strada,
    assist: AX.ASSISTS.sport,
    steer: 0,
    throttle: 0,
    brake: 0,
    rearBrake: 0,
    slideHold: false,
  };
  const inp = {
    steer: st,
    throttle: 0.3,
    brake: 0,
    rearBrake: 0,
    analog: true,
    steerAnalog: true,
    leanAssist: on,
  };
  for (let k = 0; k < 240; k++) {
    AX.Input.shape(bk, inp, L.H);
  }
  return bk.steer;
}
// need: the lean a 40 m bend takes at 50 km/h, as a steer fraction.
const DEG = Math.PI / 180;
const need =
    Math.atan((50 / KMH) ** 2 / 40 / 9.81) / (AX.BIKES.strada.maxLean * DEG);
const S = [0, 0.1, 0.2, 0.3, 0.5, 0.7, 1];
const rows = S.map((s) => ({
                     s,
                     off: shaped(s, false),
                     on: shaped(s, true),
                     against: shaped(-s, true),
                     slow: shaped(s, true, {v: 1}),
                   }));
console.log(
    '1  a 40 m left bend at 50 km/h needs steer ' + need.toFixed(2) +
    ' (of full lean)');
console.log('   stick    off     on   against(on)   at walking pace (on)');
for (const r of rows) {
  console.log(
      '   ' +
      [r.s, r.off, r.on, r.against, r.slow]
          .map((x, j) => (j ? x.toFixed(3) : x.toFixed(2)).padStart(j ? 8 : 5))
          .join(' '));
}
for (const r of rows) {
  assert(
      Math.abs(r.off - r.s) < 1e-3,
      'assist off: the stick alone (' + r.s + ' -> ' + r.off + ')');
  assert(
      Math.abs(r.against + r.s) < 1e-3,
      'against the bend: the stick alone (' + -r.s + ' -> ' + r.against + ')');
  assert(
      r.on >= r.s - 1e-3 && r.on <= 1 + 1e-9,
      'assist on: never less than the stick, never past full (' + r.s + ' -> ' +
          r.on + ')');
}
assert(
    Math.abs(rows[0].on) < 1e-9,
    'stick released: upright, the assist does not lean it on its own');
// The stick's travel (past its dead zone) as game.js shapes it:
// steer = travel ^ PAD_EXPO.
const travel = (u) => Math.pow(u, AX.Input.PAD_EXPO);
assert(
    shaped(travel(0.6), true) >= need * 0.98,
    '60 % of the stick into the bend: at least the lean the road needs (' +
        shaped(travel(0.6), true).toFixed(3) + ' vs ' + need.toFixed(3) + ')');
// Even: no tenth of the stick's travel adds more than a fifth of full lean
// (the lean must not snap between upright and full).
for (let u = 0; u < 1; u += 0.1) {
  const a = shaped(travel(u), true);
  const b = shaped(travel(Math.min(1, u + 0.1)), true);
  assert(
      b - a <= 0.2 + 1e-9,
      'even lean over the stick: ' + (u * 100).toFixed(0) + ' -> ' +
          ((u + 0.1) * 100).toFixed(0) + ' % adds ' +
          ((b - a) * 100).toFixed(0) + ' % of full lean');
}
assert(
    rows.find((r) => r.s === 0.1).on < need,
    'a light touch eases in, it does not throw the bike down');
for (let k = 1; k < rows.length; k++) {
  assert(
      rows[k].on > rows[k - 1].on,
      'more stick, more lean (' + rows[k - 1].s + ' -> ' + rows[k].s + ')');
}
assert(
    Math.abs(rows.find((r) => r.s === 1).on - 1) < 1e-3,
    'full stick: full lean');

// 2. A lazy pad rider on real roads: the stick held at a fixed amount toward
// the bend ahead, the throttle holding a speed.
function ride(trackId, bike, stick, kmh, on, keys) {
  const trk = L.track(trackId);
  const b = new AX.Bike(
      AX.BIKES[bike], trk, {assist: AX.ASSISTS.sport, isPlayer: true});
  b.placeOnGrid(0);
  const inp = {};
  const T = 90;
  let dist = 0;
  let off = null;
  let crash = null;
  let pv = null;
  for (let t = 0; t < T; t += L.H) {
    // The rider looks at the middle of the road 25 m ahead and pushes the
    // stick a fixed amount toward it (nothing when it is dead ahead).
    const it = trk.wr(b.idx + Math.round(25 / trk.ds));
    const dx = trk.px[it] - b.x;
    const dz = trk.pz[it] - b.z;
    const k = 2 * Math.sin(AX.wrapAngle(Math.atan2(dz, dx) - b.yaw)) /
        Math.max(4, Math.hypot(dx, dz));
    const st = Math.abs(k) > 0.003 ? stick * Math.sign(k) : 0;
    Object.assign(
        inp, L.BASE,
        keys ? {
          analog: false,
          steerAnalog: false,
          leanAssist: true,
          autoHang: true,
          steer: Math.sign(st),
        } :
               {
                 analog: true,
                 steerAnalog: true,
                 leanAssist: on,
                 autoHang: false,
                 steer: st,
               },
        {
          throttle: b.speed < kmh / KMH ? (keys ? 1 : 0.55) : 0,
          brake: b.speed > kmh / KMH + 3 ? (keys ? 1 : 0.4) : 0,
        });
    b.step(L.H, inp);
    if (pv) dist += Math.hypot(b.x - pv[0], b.z - pv[1]);
    pv = [b.x, b.z];
    if (b.crashed) {
      crash = b.crashType;
      break;
    }
    if (Math.abs(b.d) > trk.hw + 0.5) {
      off = +t.toFixed(1);
      break;
    }
  }
  return {dist: Math.round(dist), off, crash};
}
// The stick held at 60 % of its travel: where the assist's floor becomes full.
const LAZY = +travel(0.6).toFixed(3);
const RIDES = [
  ['capovento', 'strada', LAZY, 70],
  ['waldring', 'corsa', LAZY, 70],
  ['kesselberg', 'terra', LAZY, 45],
  ['pass', 'duetto', LAZY, 60],
];
console.log(
    '\n2  a lazy pad rider, stick ' + RIDES[0][2] +
    ' toward the bend: metres ridden before leaving the road (90 s at most;\n   the same speed through every bend, so the tightest ones can be too fast for any rider) - and a keyboard rider holding the key, for reference');
let better = 0;
for (const [tr, bike, stick, kmh] of RIDES) {
  const a = ride(tr, bike, stick, kmh, false);
  const b = ride(tr, bike, stick, kmh, true);
  const c = ride(tr, bike, stick, kmh, true, true);
  const f = (r) => (r.dist + ' m' +
                    (r.crash           ? ' crash ' + r.crash :
                         r.off != null ? ' off @' + r.off + ' s' :
                                         ' (on the road)'))
                       .padEnd(26);
  console.log(
      '   ' + (tr + ' ' + bike + ' ' + kmh + ' km/h').padEnd(28) +
      'off: ' + f(a) + 'on: ' + f(b) + 'keys (assist): ' + f(c));
  assert(
      !b.crash || b.crash === 'wall',
      tr + ': the assist must not throw the pad rider down (' + b.crash +
          '); running wide into a wall is leaving the road');
  if (b.dist > a.dist * 1.5) better++;
}
assert(
    better >= 3,
    'the assist carries the lazy pad rider clearly further on most roads (' +
        better + ' of ' + RIDES.length + ')');
console.log('\npadassist: ok');
