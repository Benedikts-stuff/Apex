/* Lean swing in a fast bend (Benedikt, 2026-12-03: "es richtet sich die ganze Zeit auf und legt sich dann wieder hin, immer und
   immer wieder"). A pad rider with LENKHILFE on (and the rider hanging off by himself) holds the stick a fixed amount into a steady
   bend, the throttle holding the speed: the bike has to settle at one lean, not stand up and lay down again every second.
   It did, by 15 - 31 deg peak to peak, period 0.8 - 1.4 s: the steer assist's measure of the road (js/input.js roadNeed) took in
   the bend ahead only while the line's correction turned the same way, so it dropped from the whole bend to nothing in one step.
     1  a ring road, radius R, every bike, a few stick amounts and speeds: the lean over 6 - 12 s
     node tools/phys/leanswing.check.js */
'use strict';
const assert = require('assert');
const L = require('./lib.js'), AX = L.AX;
const DEG = 180 / Math.PI;

/* a flat ring road turning left (yaw grows), wide open, a point every metre */
function ring(R) {
  const ds = 1, N = Math.round(2 * Math.PI * R / ds), big = new Float64Array(N).fill(1e9), zero = new Float64Array(N);
  const px = new Float64Array(N), pz = new Float64Array(N), nx = new Float64Array(N), nz = new Float64Array(N), tx = new Float64Array(N), tz = new Float64Array(N), yaw = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = i * ds / R; px[i] = R * Math.sin(a); pz[i] = R - R * Math.cos(a); yaw[i] = a; tx[i] = Math.cos(a); tz[i] = Math.sin(a); nx[i] = -Math.sin(a); nz[i] = Math.cos(a); }
  const wr = (i) => ((i % N) + N) % N;
  return { n: N, ds, length: N * ds, hw: 30, open: false, flat: true, px, pz, py: null, nx, nz, tx, tz, yaw, lk: zero, ld: zero,
    bar: [big, big], barType: [zero, zero], gr: null, kerbW: 0, startIdx: 0, wr,
    nearest: (x, z) => wr(Math.round(Math.atan2(x, R - z) * R / ds)), lateral: (i, x, z) => R - Math.hypot(x, z - R),      // + toward the centre (+n)
    along: () => 0, surfaceAt: () => 0, heightAt: () => 0, gridSlot: () => [0, 0, 0, 0] };
}
const rings = {};
function swing(bike, R, kmh, stick) {
  const trk = rings[R] || (rings[R] = ring(R)), b = new AX.Bike(AX.BIKES[bike], trk, { assist: AX.ASSISTS.sport, isPlayer: true });
  const v0 = kmh / 3.6;
  b.reset(0, 0, 0, 0); b.vx = v0; b.speed = b.vf = v0; b.gear = 0; const g = b.spec.gears; while (b.gear < g.length - 1 && v0 > g[b.gear] * 0.8) b.gear++;
  b.lean = Math.atan(v0 * v0 / R / 9.81); b.steer = stick;      // already in the bend, leaned as it needs
  const inp = {}, ls = [];
  for (let t = 0; t < 12; t += L.H) {
    Object.assign(inp, L.BASE, { analog: true, steerAnalog: true, leanAssist: true, autoHang: true, steer: stick, throttle: Math.max(0, Math.min(1, 0.25 + 0.5 * (v0 - b.vf))) });
    b.step(L.H, inp);
    if (b.crashed) return { crash: b.crashType };
    if (t > 6) ls.push(b.lean * DEG);
  }
  return { lo: Math.min(...ls), hi: Math.max(...ls) };
}
console.log('1  pad, LENKHILFE, stick held into a steady bend: lean over 6 - 12 s [deg]');
let worst = 0;
for (const bike of ['corsa', 'strada', 'duetto', 'saetta', 'tempesta', 'fumo', 'terra']) {
  const cells = [];
  for (const [R, kmh] of [[80, 90], [150, 120], [200, 150]]) for (const stick of [0.2, 0.4]) {
    const r = swing(bike, R, kmh, stick);
    assert(!r.crash, bike + ' R' + R + ' ' + kmh + ' km/h stick ' + stick + ': crashed (' + r.crash + ')');
    const pp = r.hi - r.lo; worst = Math.max(worst, pp);
    cells.push(('R' + R + '/' + kmh + '/' + stick + ' ' + r.lo.toFixed(1) + '-' + r.hi.toFixed(1)).padEnd(24));
    assert(pp < 2, bike + ' R' + R + ' ' + kmh + ' km/h stick ' + stick + ': the lean swings ' + r.lo.toFixed(1) + ' .. ' + r.hi.toFixed(1) + ' deg with the stick held');
  }
  console.log('   ' + bike.padEnd(9) + cells.join(''));
}
console.log('\nleanswing: ok (largest swing ' + worst.toFixed(1) + ' deg)');
