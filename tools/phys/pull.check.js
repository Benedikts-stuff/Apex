/**
 * @fileoverview Checks the pull from low and middle revs: the TERRA 1250 has
 * the most torque low down in the game, but no high top speed.
 *
 * Every bike on the flat, no aids (Sport), keys, the same full throttle:
 *   gear      the drive the engine gives in 2nd at 2000-5000 rpm:
 *             acceleration [m/s²] (aFull) and the force at the rear tyre [N]
 *   2nd       out of a hairpin in 2nd: rolling at 30 km/h in 2nd, the
 *             throttle opened wide and held to 100 km/h. The box shifts up as
 *             usual but does not kick down (a tiny dummy 1st below 2nd).
 *             Weight forward (fwd) and in the middle (mid); the rider's own
 *             roll-off holds the wheelie. Also with the Easy aids (TC +
 *             wheelie control). F: the mean drive force at the rear tyre [N]
 *   kickdown  the same from 30 km/h, but the box picks its gear (it kicks
 *             down to 1st, as in the game)
 *   0→100     from a standstill, weight forward
 *   top       the top speed (60 s full throttle), sitting up and tucked in
 *             (weight forward)
 * Above about 70 km/h every bike is held by its power to weight (or its rear
 * tyre) rather than by its torque: the TERRA (100 kW in 322 kg) has the most
 * force at the tyre but not the most acceleration there, so the time to
 * 100 km/h is printed, and only the force asserted.
 *
 *     node tools/phys/pull.check.js            (--table: print only)
 */
'use strict';
const assert = require('assert');
const L = require('./lib.js');
const AX = L.AX;
const BIKES = AX.BIKE_ORDER.slice();
const KEYS = {
  analog: false,
  steerAnalog: false,
  leanAssist: true,
  autoHang: true,
};
const RPM = [2000, 2500, 3000, 3500, 4000, 4500, 5000];
const KMH = 3.6;

// From 30 km/h (or v0 [m/s]) to 100 km/h, full throttle. g0: the gear it
// starts in (1 = 2nd, held: no kick-down), or 0 (the box picks).
function sprint(id, g0, bodyY, assist, v0) {
  const s0 = AX.BIKES[id];
  const spec = g0 ?
      Object.assign(
          {}, s0,
          {gears: s0.gears.map((g, i) => (i < g0 ? 0.001 * (i + 1) : g))}) :
      s0;
  const b = new AX.Bike(
      spec, L.track('flat'),
      {assist: AX.ASSISTS[assist || 'sport'], isPlayer: true});
  v0 = v0 == null ? 30 / KMH : v0;
  b.reset(0, 0, 0, 0);
  b.vx = b.speed = b.vf = v0;
  b.gear = g0;
  const inp = {};
  let t = 0;
  let pk = 0;
  let F = 0;
  let n = 0;
  for (; t < 20 && b.speed < 100 / KMH; t += L.H) {
    const v = b.speed;
    Object.assign(inp, L.BASE, KEYS, {throttle: 1, bodyY});
    b.step(L.H, inp);
    pk = Math.max(pk, b.pitch);
    F += (b.speed - v) / L.H * s0.mass;
    n++;
    if (b.crashed) return {t: null, crash: b.crashType + '@' + t.toFixed(2)};
  }
  return {
    t: +t.toFixed(2),
    F: Math.round(F / n),
    pitch: +(pk * L.DEG).toFixed(1),
    crash: null,
  };
}

const res = {};
for (const id of BIKES) {
  const spec = AX.BIKES[id];
  const b = new AX.Bike(
      spec, L.track('flat'), {assist: AX.ASSISTS.sport, isPlayer: true});
  const gear = {};
  for (const rpm of RPM) {
    const a = b.thrustK * AX.torqueAt(spec, rpm / spec.redline) *
        (spec.gearTq ? spec.gearTq[1] || 1 : 1) / spec.gears[1];
    gear[rpm] = {a: +a.toFixed(2), N: Math.round(a * spec.mass)};
  }
  const top = (bodyY) => {
    const o = L.run('alt', id, {
      v0: Math.min(50, spec.dragTop * 0.8),
      T: 60,
      script: () => Object.assign({}, KEYS, {throttle: 1, bodyY}),
    });
    return +(L.max(o.tr, (e) => e.v) * KMH).toFixed(1);
  };
  res[id] = {
    gear,
    fwd: sprint(id, 1, 1),
    mid: sprint(id, 1, 0),
    easy: sprint(id, 1, 0, 'easy'),
    kick: sprint(id, 0, 1),
    kickMid: sprint(id, 0, 0),
    standing: sprint(id, 0, 1, 'sport', 0),
    top: top(0),
    tuck: top(1),
  };
}

const pad = (s, n) => String(s).padStart(n);
const ts = (r) => (r.crash ? 'CRASH' : r.t.toFixed(2) + ' s');
console.log(
    '2nd gear, the acceleration the engine gives [m/s²] (force at the rear tyre [N])');
console.log(pad('', 10) + RPM.map((r) => pad(r, 14)).join(''));
for (const id of BIKES) {
  console.log(
      pad(id, 10) +
      RPM.map(
             (r) => pad(
                 res[id].gear[r].a.toFixed(2) + ' (' + res[id].gear[r].N + ')',
                 14))
          .join(''));
}
console.log(
    '\n30 → 100 km/h' +
    '\n' + pad('', 10) + pad('2nd fwd', 10) + pad('F [N]', 7) +
    pad('2nd mid', 10) + pad('F [N]', 7) + pad('2nd Easy', 10) +
    pad('kickdown', 10) + pad('kd mid', 9) + pad('0→100', 9) + pad('pitch', 7) +
    pad('top km/h', 10) + pad('tucked', 8));
for (const id of BIKES) {
  const r = res[id];
  console.log(
      pad(id, 10) + pad(ts(r.fwd), 10) + pad(r.fwd.F, 7) + pad(ts(r.mid), 10) +
      pad(r.mid.F, 7) + pad(ts(r.easy), 10) + pad(ts(r.kick), 10) +
      pad(ts(r.kickMid), 9) + pad(ts(r.standing), 9) +
      pad(r.fwd.pitch + '°', 7) + pad(r.top, 10) + pad(r.tuck, 8));
}
if (process.argv.includes('--table')) process.exit(0);

const T = res.terra;
const others = BIKES.filter((b) => b !== 'terra');
for (const o of others) {
  for (const rpm of RPM) {
    assert(
        T.gear[rpm].a > res[o].gear[rpm].a,
        'terra: the most acceleration in 2nd at ' + rpm + ' rpm (' +
            T.gear[rpm].a + ' vs ' + o + ' ' + res[o].gear[rpm].a + ')');
    assert(
        T.gear[rpm].N > res[o].gear[rpm].N,
        'terra: the most force in 2nd at ' + rpm + ' rpm (' + T.gear[rpm].N +
            ' vs ' + o + ' ' + res[o].gear[rpm].N + ')');
  }
  for (const k of ['fwd', 'mid']) {
    assert(
        T[k].F > res[o][k].F,
        'terra: the most drive force out of a hairpin in 2nd (' + k + ': ' +
            T[k].F + ' N vs ' + o + ' ' + res[o][k].F + ' N)');
  }
}
for (const k of ['fwd', 'mid', 'easy', 'kick', 'kickMid', 'standing']) {
  assert(!T[k].crash, 'terra stays up (' + k + ': ' + T[k].crash + ')');
}
for (const k of ['top', 'tuck']) {
  assert(
      T[k] >= 195 && T[k] <= 200,
      'terra tops out at 195 - 200 km/h (' + k + ': ' + T[k] + ')');
}
assert(
    T.tuck < res.duetto.tuck - 20,
    'terra tops out well under the Duetto (' + T.tuck + ' vs ' +
        res.duetto.tuck + ')');
console.log('pull checks passed');
