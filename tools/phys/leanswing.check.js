/**
 * @fileoverview Lean swing in a fast bend: a pad rider with LENKHILFE on
 * (and hanging off by himself) holds the stick a fixed amount into a steady
 * bend, the throttle holding the speed. The bike has to settle at one lean,
 * not stand up and lay down again every second.
 *
 * Guards a fixed bug: the lean swung by 15 - 31 deg peak to peak, period
 * 0.8 - 1.4 s, because the steer assist's measure of the road (js/input.js
 * roadNeed) took in the bend ahead only while the line's correction turned
 * the same way, so it dropped from the whole bend to nothing in one step.
 *
 * 1  A ring road, radius R, every bike, a few stick amounts and speeds: the
 *    lean over 6 - 12 s must swing by less than 2 deg.
 *     node tools/phys/leanswing.check.js
 */
'use strict';
const assert = require('assert');
const L = require('./lib.js');
const AX = L.AX;
const DEG = 180 / Math.PI;

// A flat ring road of radius R [m] turning left (yaw grows), wide open, a
// point every metre.
function ring(R) {
  const ds = 1;
  const N = Math.round(2 * Math.PI * R / ds);
  const big = new Float64Array(N).fill(1e9);
  const zero = new Float64Array(N);
  const px = new Float64Array(N);
  const pz = new Float64Array(N);
  const nx = new Float64Array(N);
  const nz = new Float64Array(N);
  const tx = new Float64Array(N);
  const tz = new Float64Array(N);
  const yaw = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = i * ds / R;
    px[i] = R * Math.sin(a);
    pz[i] = R - R * Math.cos(a);
    yaw[i] = a;
    tx[i] = Math.cos(a);
    tz[i] = Math.sin(a);
    nx[i] = -Math.sin(a);
    nz[i] = Math.cos(a);
  }
  const wr = (i) => ((i % N) + N) % N;
  return {
    n: N,
    ds,
    length: N * ds,
    hw: 30,
    open: false,
    flat: true,
    px,
    pz,
    py: null,
    nx,
    nz,
    tx,
    tz,
    yaw,
    lk: zero,
    ld: zero,
    bar: [big, big],
    barType: [zero, zero],
    gr: null,
    kerbW: 0,
    startIdx: 0,
    wr,
    // lateral: + toward the centre (+n).
    nearest: (x, z) => wr(Math.round(Math.atan2(x, R - z) * R / ds)),
    lateral: (i, x, z) => R - Math.hypot(x, z - R),
    along: () => 0,
    surfaceAt: () => 0,
    heightAt: () => 0,
    gridSlot: () => [0, 0, 0, 0],
  };
}
const rings = {};
// Rides the ring for 12 s with the stick held; returns the lean range
// {lo, hi} [deg] over 6 - 12 s, or {crash}.
function swing(bike, R, kmh, stick) {
  const trk = rings[R] || (rings[R] = ring(R));
  const b = new AX.Bike(
      AX.BIKES[bike], trk, {assist: AX.ASSISTS.sport, isPlayer: true});
  const v0 = kmh / 3.6;
  b.reset(0, 0, 0, 0);
  b.vx = v0;
  b.speed = b.vf = v0;
  b.gear = 0;
  const g = b.spec.gears;
  while (b.gear < g.length - 1 && v0 > g[b.gear] * 0.8) {
    b.gear++;
  }
  // Already in the bend, leaned as it needs.
  b.lean = Math.atan(v0 * v0 / R / 9.81);
  b.steer = stick;
  const inp = {};
  const ls = [];
  for (let t = 0; t < 12; t += L.H) {
    Object.assign(inp, L.BASE, {
      analog: true,
      steerAnalog: true,
      leanAssist: true,
      autoHang: true,
      steer: stick,
      throttle: Math.max(0, Math.min(1, 0.25 + 0.5 * (v0 - b.vf))),
    });
    b.step(L.H, inp);
    if (b.crashed) return {crash: b.crashType};
    if (t > 6) ls.push(b.lean * DEG);
  }
  return {lo: Math.min(...ls), hi: Math.max(...ls)};
}
console.log(
    '1  pad, LENKHILFE, stick held into a steady bend: lean over 6 - 12 s [deg]');
let worst = 0;
for (const bike
         of ['corsa', 'strada', 'duetto', 'saetta', 'tempesta', 'fumo',
             'terra']) {
  const cells = [];
  for (const [R, kmh] of [[80, 90], [150, 120], [200, 150]]) {
    for (const stick of [0.2, 0.4]) {
      const r = swing(bike, R, kmh, stick);
      assert(
          !r.crash,
          bike + ' R' + R + ' ' + kmh + ' km/h stick ' + stick + ': crashed (' +
              r.crash + ')');
      const pp = r.hi - r.lo;
      worst = Math.max(worst, pp);
      cells.push(('R' + R + '/' + kmh + '/' + stick + ' ' + r.lo.toFixed(1) +
                  '-' + r.hi.toFixed(1))
                     .padEnd(24));
      assert(
          pp < 2,
          bike + ' R' + R + ' ' + kmh + ' km/h stick ' + stick +
              ': the lean swings ' + r.lo.toFixed(1) + ' .. ' +
              r.hi.toFixed(1) + ' deg with the stick held');
    }
  }
  console.log('   ' + bike.padEnd(9) + cells.join(''));
}
console.log('\nleanswing: ok (largest swing ' + worst.toFixed(1) + ' deg)');
