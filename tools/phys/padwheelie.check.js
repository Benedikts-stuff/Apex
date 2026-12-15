/**
 * @fileoverview Checks that wheelies behave like real ones, on every bike.
 *
 * The higher the front, the less the engine has to lift, so the faster it
 * climbs: held wide open it runs away and loops. A skilled rider rides it on
 * the throttle and the rear brake, and creeping a little past the tipping
 * point (pBal = atan2(cgB, cgH)) the rear brake still saves it. Braking in a
 * wheelie brings the front down fast.
 * Not too fast: a front that reaches the tipping point 0.13-0.24 s after
 * 20 degrees is beyond anyone. Not a catch that never lets it go over: that
 * takes the skill away. Not heavy damping: it climbs at an even pace, not
 * like a wheelie.
 *
 *     node tools/phys/padwheelie.check.js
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
const REACT = 0.25;  // a rider's reaction time [s]
const pBalOf = (b) => Math.atan2(AX.BIKES[b].cgB, AX.BIKES[b].cgH);
const peak = (o) => Math.max(...o.tr.map((e) => e.pitch * DEG));
const KEYS = {
  analog: false,
  steerAnalog: false,
  leanAssist: true,
  autoHang: true,
};

// A skilled rider on the pad: he sees REACT late and reckons where the front
// is by now (angle + rate x REACT). Full throttle until it is up, then he
// rides it on the throttle (angle and rate) 10 degrees under the tipping
// point, and feeds in the rear brake as it heads towards it.
function skilled(bal) {
  const h = [];
  let up = false;
  return (t, b) => {
    h.push([t, b.pitch * DEG, b.pitchVel * DEG]);
    const s = h.find((x) => x[0] >= t - REACT) || h[0];
    const p = s[1] + s[2] * REACT;
    if (s[1] > 5) up = true;
    const thr = up ? 0.45 + 0.03 * (bal - 10 - p) - 0.012 * s[2] : 1;
    // The pedal by feel: from the tipping point on, full 10 degrees over.
    return {
      throttle: Math.max(0, Math.min(1, thr)),
      rearBrake: Math.max(0, Math.min(1, (p - bal) / 10)),
    };
  };
}
// Just past the tipping point: 3 degrees over, still going up at 30 deg/s,
// at 15 m/s on the little throttle a balance needs.
function over(bal, save) {
  return (t, b) => {
    if (t === 0) {
      b.pitch = bal + 3 / DEG;
      b.pitchVel = 30 / DEG;
    }
    return save && t >= REACT ? {throttle: 0, rearBrake: 1} : {throttle: 0.15};
  };
}

const res = {};
for (const b of BIKES) {
  const bal = pBalOf(b) * DEG;
  const r = res[b] = {pBal: +bal.toFixed(1)};
  const full =
      L.run('alt', b, {T: 6, assist: 'sport', script: () => ({throttle: 1})});
  const rate = (d) => {
    const i = full.tr.findIndex((e) => e.pitch * DEG > d);
    return i > 0 ? (full.tr[i].pitch - full.tr[i - 1].pitch) / L.H * DEG : null;
  };
  r.fullCrash = full.crash ? full.crash.type : null;
  r.rate = [10, 20, 30, 40].map((d) => +(rate(d) || 0).toFixed(0));
  const sk = L.run('alt', b, {T: 8, assist: 'sport', script: skilled(bal)});
  r.skilled = {
    crash: sk.crash ? sk.crash.type : null,
    wheelieS:
        +(sk.tr.filter((e) => e.pitch * DEG > 10).length * L.H).toFixed(1),
    peak: +peak(sk).toFixed(0),
  };
  const sv = L.run(
      'alt', b, {v0: 15, T: 5, assist: 'sport', script: over(pBalOf(b), true)});
  const nv = L.run(
      'alt', b,
      {v0: 15, T: 5, assist: 'sport', script: over(pBalOf(b), false)});
  r.save = {
    crash: sv.crash ? sv.crash.type : null,
    peak: +peak(sv).toFixed(0),
    down: sv.tr[sv.tr.length - 1].pitch * DEG < 2,
  };
  r.noSave = nv.crash ? nv.crash.type : null;
  // Braking in a wheelie brings the front down fast: steady at 35 degrees
  // and 15 m/s, throttle shut.
  r.drop = {};
  for (const [n, i] of [
           ['none', {}], ['front', {brake: 1}], ['rear', {rearBrake: 1}]]) {
    const o = L.run('alt', b, {
      v0: 15,
      T: 3,
      assist: 'sport',
      script: (t, bk) => {
        if (t === 0) {
          bk.pitch = 35 / DEG;
          bk.pitchVel = 0;
        }
        return Object.assign({throttle: 0}, i);
      },
    });
    // Held on after it lands, the front brake may stand it on its nose: that
    // is the stoppie's business.
    const land = o.tr.find((e) => e.t > 0 && e.pitch <= 0);
    r.drop[n] = land ? +land.t.toFixed(2) : null;
  }
  r.keys = [0, -1].map((by) => {
    const o = L.run('alt', b, {
      T: 6,
      assist: 'sport',
      script: () => Object.assign({throttle: 1, bodyY: by}, KEYS),
    });
    return o.crash ? o.crash.type : null;
  });
}
console.log(JSON.stringify(res));
for (const b of BIKES) {
  const r = res[b];
  assert.strictEqual(
      r.fullCrash, 'loop',
      b + ': the throttle held wide open runs away and loops it');
  assert(
      r.rate[3] >= 1.4 * r.rate[1] && r.rate[2] > r.rate[1] &&
          r.rate[1] > r.rate[0],
      b + ': the higher the front, the faster it climbs (deg/s at 10, 20, 30, 40: ' +
          r.rate + ')');
  assert(
      !r.skilled.crash && r.skilled.wheelieS >= 3.5 &&
          r.skilled.peak >= r.pBal - 15,
      b + ': a skilled rider, ' + REACT +
          ' s late, rides it high for 3.5 s on throttle and rear brake (' +
          JSON.stringify(r.skilled) + ')');
  assert(
      !r.save.crash && r.save.down,
      b + ': 3 degrees past the tipping point, throttle shut and the rear brake ' +
          REACT + ' s later bring it back (' + JSON.stringify(r.save) + ')');
  assert.strictEqual(
      r.noSave, 'loop', b + ': ... and doing nothing there it goes over');
  assert(
      r.drop.front <= 0.35 && r.drop.rear <= 0.4,
      b + ': braking in a wheelie lands it from 35 degrees within 0.35 s on the lever, 0.4 s on the pedal (' +
          JSON.stringify(r.drop) + ')');
  assert(
      r.drop.none > Math.max(r.drop.front, r.drop.rear) && r.drop.none <= 0.7,
      b + ': ... with only the throttle shut it comes down quickly too, in about half a second (the rally, its tipping point lower, 0.66 s), though the brakes are quicker still (' +
          JSON.stringify(r.drop) +
          ') - it took about a second until 2026-12-03 (WHEELIE_RELEASE, tools/phys/wheeliedrop.check.js)');
  assert.deepStrictEqual(
      r.keys, [null, null],
      b + ': on the keys W held does not loop it (the instinct), neutral and sitting back');
}
console.log('wheelie checks passed');
