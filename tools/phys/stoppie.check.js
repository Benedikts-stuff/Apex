/**
 * @fileoverview Checks that stoppies go the way wheelies do, on every bike.
 *
 * The higher the rear, the faster it climbs, yet slowly enough to ride on the
 * lever; held on hard it still goes over; let go of the lever and the rear
 * comes down, the further over, the faster. The failure this guards against:
 * from lifting to going over in about 0.7 s, and let go at 30 degrees it went
 * over all the same. On the pad, Sport (no ABS), upright, 20 m/s (the full
 * lever: 25 m/s; letting go: 22 m/s). Prints the measured values as JSON.
 *
 *     node tools/phys/stoppie.check.js
 */
'use strict';
const assert = require('assert');
const L = require('./lib.js');
const DEG = L.DEG;
const AX = L.AX;
const BIKES = [
  'corsa',
  'strada',
  'saetta',
  'duetto',
  'supermoto',
  'rally',
  'fumo',
  'terra',
];
const REACT = 0.25;
const tipOf = (b) => {
  const s = AX.BIKES[b];
  return Math.atan2(s.wheelbase - s.cgB, s.cgH) * DEG;
};
// How far the rear is up [deg].
const up = (e) => -e.pitch * DEG;

/**
 * A skilled rider: sees REACT [s] late, reckons where the rear is by now, and
 * rides the lever to hold it 15 degrees under the tipping point.
 * @param {number} tip The bike's tipping point [deg].
 * @return {function(number, !Object): {brake: number}} The input script for
 *     L.run: time [s] and bike in, the front brake 0..1 out.
 */
function skilled(tip) {
  const h = [];
  let lifted = false;
  return (t, b) => {
    h.push([t, up(b), -b.pitchVel * DEG]);
    const s = h.find((x) => x[0] >= t - REACT) || h[0];
    const p = s[1] + s[2] * REACT;
    if (s[1] > 3) lifted = true;
    return {
      brake: lifted ?
          Math.max(0, Math.min(1, 0.6 + 0.03 * (tip - 15 - p) - 0.012 * s[2])) :
          1,
    };
  };
}
/**
 * Full front brake until the rear is up more than `at`, then off.
 * @param {number} at Rear lift at which the lever is let go [deg].
 * @return {function(number, !Object): {brake: number, _off: ?number}} The
 *     input script for L.run; _off is the time it let go [s], or null.
 */
function release(at) {
  let off = null;
  return (t, b) => {
    if (off == null && up(b) > at) off = t;
    return {brake: off == null ? 1 : 0, _off: off};
  };
}

const res = {};
for (const b of BIKES) {
  const tip = tipOf(b);
  const r = res[b] = {tip: +tip.toFixed(0)};
  // At 25 m/s (90 km/h): from 20 m/s the tall rally bike stops before it gets
  // over.
  const full = L.run(
      'alt', b, {v0: 25, T: 3, assist: 'sport', script: () => ({brake: 1})});
  const tAt = (o, d) => {
    const e = o.tr.find((x) => up(x) > d);
    return e ? e.t : null;
  };
  const rate = (d) => {
    const i = full.tr.findIndex((e) => up(e) > d);
    return i > 0 ? (up(full.tr[i]) - up(full.tr[i - 1])) / L.H : null;
  };
  r.fullCrash = full.crash ? full.crash.type : null;
  r.rate = [5, 15, 30].map((d) => +(rate(d) || 0).toFixed(0));
  r.t10to30 = tAt(full, 10) != null && tAt(full, 30) != null ?
      +(tAt(full, 30) - tAt(full, 10)).toFixed(2) :
      null;
  r.rel = {};
  for (const at of [15, 30]) {
    // 22 m/s: from 20 the tall rally bike's speed runs out before 30 degrees.
    let off = null;
    const o = L.run('alt', b, {
      v0: 22,
      T: 4,
      assist: 'sport',
      script: (t, bk) => {
        if (off == null && up(bk) > at) off = t;
        return {brake: off == null ? 1 : 0};
      },
    });
    if (off == null) {
      r.rel[at] =
          {crash: null, land: null, peak: null, fall10: null, never: true};
      continue;
    }
    const land = o.tr.find((e) => off != null && e.t > off && e.pitch >= 0);
    const i = o.tr.findIndex(
        (e, k) => off != null && e.t > off && k > 0 && up(e) < 10 &&
            up(o.tr[k - 1]) >= 10);
    r.rel[at] = {
      crash: o.crash ? o.crash.type : null,
      land: land ? +(land.t - off).toFixed(2) : null,
      peak: +Math.max(...o.tr.map(up)).toFixed(0),
      fall10: i > 0 ? +((up(o.tr[i - 1]) - up(o.tr[i])) / L.H).toFixed(0) :
                      null,
    };
  }
  const sk =
      L.run('alt', b, {v0: 20, T: 4, assist: 'sport', script: skilled(tip)});
  r.skilled = {
    crash: sk.crash ? sk.crash.type : null,
    upS: +(sk.tr.filter((e) => up(e) > 5).length * L.H).toFixed(2),
    peak: +Math.max(...sk.tr.map(up)).toFixed(0),
  };
}
/**
 * Full-lever run on the flat with a given ABS level. With ABS on the front
 * only (level 1) the stoppie is the rider's as well: no rear-lift mitigation,
 * as with the wheelie, where only the wheelie control holds it. But it lets
 * the rear up more slowly than no ABS: more time to react. Cornering ABS
 * (level 2) keeps it down.
 * @param {string} b The bike id (AX.BIKES).
 * @param {number} abs The ABS level: 0 off, 1 front only, 2 cornering.
 * @param {function(number, !Object): !Object} script The input script: time
 *     [s] and bike in, inputs out.
 * @return {{crash: ?string, peak: number, t10to30: ?number}} The crash type or
 *     null, the highest rear lift [deg], and the time from 10 to 30 degrees
 *     [s] (null if it never got there).
 */
function absRun(b, abs, script) {
  // 30 m/s (108 km/h): with ABS 1 the tall rally bike needs it to get over.
  const E = L.ENGINES.alt;
  const bk = new AX.Bike(AX.BIKES[b], L.track('flat'), {
    assist: AX.makeAssist('sport', {tc: 0, abs, wc: 0, eb: 1}),
    isPlayer: true,
  });
  E.spawn(bk, 30);
  const inp = {};
  let crash = null;
  let pk = 0;
  let t10 = null;
  let t30 = null;
  for (let i = 0; i < Math.round(3 / L.H); i++) {
    Object.assign(inp, L.BASE, script(i * L.H, bk));
    bk.step(L.H, inp);
    pk = Math.max(pk, up(bk));
    if (t10 == null && up(bk) > 10) t10 = i * L.H;
    if (t30 == null && up(bk) > 30) t30 = i * L.H;
    if (bk.crashed) {
      crash = bk.crashType;
      break;
    }
  }
  return {
    crash,
    peak: +pk.toFixed(0),
    t10to30: t10 != null && t30 != null ? +(t30 - t10).toFixed(2) : null,
  };
}
for (const b of BIKES) {
  res[b].abs = {
    0: absRun(b, 0, () => ({brake: 1})),
    1: absRun(b, 1, () => ({brake: 1})),
    2: absRun(b, 2, () => ({brake: 1})),
  };
}
console.log(JSON.stringify(res));
for (const b of BIKES) {
  const r = res[b];
  assert.strictEqual(
      r.fullCrash, 'stoppie',
      b + ': the lever held on hard still stands it on its nose and over');
  assert(
      r.rate[2] >= 1.4 * r.rate[1] && r.rate[1] > r.rate[0],
      b + ': the higher the rear, the faster it climbs (deg/s at 5, 15, 30: ' +
          r.rate + ')');
  assert(
      r.t10to30 >= 0.3,
      b + ': from 10 to 30 degrees on the full lever takes at least 0.3 s (' +
          r.t10to30 + ')');
  assert(
      !r.rel[15].crash && r.rel[15].land != null && r.rel[15].land <= 0.6,
      b + ': let go at 15 degrees, the rear is down within 0.6 s (' +
          JSON.stringify(r.rel[15]) + ')');
  assert(
      !r.rel[30].crash && r.rel[30].land != null && r.rel[30].land <= 0.8,
      b + ': let go at 30 degrees, it comes back down too, within 0.8 s (' +
          JSON.stringify(r.rel[30]) + ')');
  assert(
      r.rel[30].fall10 > r.rel[15].fall10,
      b + ': ... and the further over it was, the faster it falls (deg/s at 10: ' +
          r.rel[30].fall10 + ' vs ' + r.rel[15].fall10 + ')');
  assert.strictEqual(
      r.abs[1].crash, 'stoppie',
      b + ': ABS on the front only: the full lever still stands it over (' +
          JSON.stringify(r.abs[1]) + ')');
  assert(
      r.abs[1].t10to30 >= 1.6 * r.abs[0].t10to30,
      b + ': ... but slower than without ABS, more time to react (10 -> 30 degrees: ' +
          r.abs[1].t10to30 + ' s vs ' + r.abs[0].t10to30 + ' s)');
  assert(
      !r.abs[2].crash && r.abs[2].peak <= 10,
      b + ': cornering ABS keeps the rear down (' + JSON.stringify(r.abs[2]) +
          ')');
  assert(
      !r.skilled.crash && r.skilled.upS >= 0.8,
      b + ': a skilled rider, ' + REACT +
          ' s late, rides a stoppie on the lever for 0.8 s - about as long as 20 m/s lasts under the lever (' +
          JSON.stringify(r.skilled) + ')');
}
console.log('stoppie checks passed');
