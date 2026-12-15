/**
 * @fileoverview Balancing a wheelie past the tipping point on the rear brake.
 *
 * LOOP_PITCH (js/physics.js) is 102 deg, past upright, so a rider can still
 * balance behind the tipping point with the brake. A wheelie held far past
 * the balance point (pBal = atan2(cgB, cgH), 41 - 49 deg), at a height
 * between the old limit (1.507 rad, 86.3 deg) and the new, still creeping
 * up, throttle shut and the rear brake on, comes back down without a crash;
 * the same with no brake still goes over, and at LOOP_PITCH at the latest.
 * Every bike, raw (sport) and off. At the old limit the first part fails by
 * construction: the bike starts above it.
 *     node tools/phys/wheeliebrake.check.js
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
  'tempesta',
];
// Old and new loop limits [rad]; L.DEG is rad -> deg (57.3).
const OLD = 1.507;
const NEW = 102 / DEG;
// Start pitch [rad] (88.8, 95.1, 99.1 deg): between the old limit and the
// new. Still rising at 8 deg/s the brake needs about 1.3 deg to stop it, so
// from 100.8 deg it would reach 102.
const START = [1.55, 1.66, 1.73];
// Still going up at 8 deg/s as the brake comes in.
const CREEP = 8 / DEG;
const pBalOf = (b) => Math.atan2(AX.BIKES[b].cgB, AX.BIKES[b].cgH);

// A script that starts the bike at pitch p0, creeping up, throttle shut.
const at = (p0, inp) => (t, b) => {
  if (t === 0) {
    b.pitch = p0;
    b.pitchVel = CREEP;
  }
  return Object.assign({throttle: 0}, inp);
};
const res = {};
let bad = 0;
for (const b of BIKES) {
  for (const as of ['sport', 'off']) {
    for (const p0 of START) {
      const k = b + ' ' + as + ' ' + (p0 * DEG).toFixed(1) + ' deg';
      const br = L.run(
          'alt', b, {v0: 15, T: 4, assist: as, script: at(p0, {rearBrake: 1})});
      const nb =
          L.run('alt', b, {v0: 15, T: 4, assist: as, script: at(p0, {})});
      // The highest pitch while still riding.
      const before = (o) => Math.max(
          ...o.tr.slice(0, o.crash ? -1 : undefined).map((e) => e.pitch));
      const land = br.tr.find((e) => e.t > 0 && e.pitch <= 0);
      const r = res[k] = {
        pBal: +(pBalOf(b) * DEG).toFixed(1),
        brake: {
          crash: br.crash ? br.crash.type : null,
          peak: +(before(br) * DEG).toFixed(1),
          land: land ? +land.t.toFixed(2) : null,
        },
        none: {
          crash: nb.crash ? nb.crash.type + '@' + nb.crash.t : null,
          peak: +(before(nb) * DEG).toFixed(1),
        },
      };
      const okB =
          !r.brake.crash && r.brake.land != null && r.brake.peak < NEW * DEG;
      const okN =
          !!nb.crash && nb.crash.type === 'loop' && before(nb) <= NEW + 1e-9;
      if (!okB || !okN) {
        bad++;
        console.log('FAIL ' + k + ' ' + JSON.stringify(r));
      }
    }
  }
}
console.log(JSON.stringify(res));
for (const [k, r] of Object.entries(res)) {
  assert(
      !r.brake.crash && r.brake.land != null && r.brake.peak < NEW * DEG,
      k + ': past the tipping point (' + r.pBal +
          ' deg), throttle shut and the rear brake on, it comes back down without a crash (' +
          JSON.stringify(r.brake) + ')');
  // r.none.peak is rounded to 0.1 deg, hence + 0.05.
  assert(
      r.none.crash && r.none.crash.startsWith('loop') &&
          r.none.peak <= NEW * DEG + 0.05,
      k + ': ... with no brake it still loops, at ' + (NEW * DEG).toFixed(1) +
          ' deg at the latest (' + JSON.stringify(r.none) + ')');
}
assert(Math.abs(NEW * DEG - 102) < 1e-9, 'the new limit is 102 deg');
console.log(
    'wheelie brake checks passed (' + Object.keys(res).length + ' cases)');
