/**
 * @fileoverview Checks the throttle shut in a wheelie: well below the tipping
 * point the front drops quickly (WHEELIE_RELEASE, js/physics.js), while close
 * to the tipping point it still floats.
 *
 * From 30 deg the front is down in under 0.55 s, from 15 deg in under 0.4 s;
 * 2 deg under the tipping point it floats for over 0.8 s. Every bike, raw
 * (off) and with the electronics (sport); no brakes, at 12 and 25 m/s. Past
 * the tipping point the shut throttle does not save it:
 * tools/phys/wheeliebrake.check.js.
 *
 *     node tools/phys/wheeliedrop.check.js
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
// The tipping point [deg]: the pitch where the centre of gravity stands over
// the rear contact patch.
const pBalOf = (b) => Math.atan2(AX.BIKES[b].cgB, AX.BIKES[b].cgH) * DEG;
// Starts bike b in a wheelie at a0 deg with the throttle shut; land is the
// time [s] the front is down again (null: not within 4 s).
const drop = (b, as, v0, a0) => {
  const o = L.run('alt', b, {
    v0,
    T: 4,
    assist: as,
    script: (t, bk) => {
      if (t === 0) {
        bk.pitch = a0 / DEG;
        bk.pitchVel = 0;
      }
      return {throttle: 0};
    },
  });
  const land = o.tr.find((e) => e.t > 0 && e.pitch <= 0);
  return {
    crash: o.crash ? o.crash.type : null,
    land: land ? +land.t.toFixed(2) : null,
  };
};
const res = {};
for (const b of BIKES) {
  for (const as of ['off', 'sport']) {
    for (const v0 of [12, 25]) {
      const k = b + ' ' + as + ' ' + v0;
      const near = pBalOf(b) - 2;
      const r = res[k] = {
        d15: drop(b, as, v0, 15),
        d30: drop(b, as, v0, 30),
        near: drop(b, as, v0, near),
      };
      assert(
          !r.d15.crash && r.d15.land != null && r.d15.land < 0.4,
          k + ': from 15 deg, throttle shut, the front is down in under 0.4 s ' +
              JSON.stringify(r.d15));
      assert(
          !r.d30.crash && r.d30.land != null && r.d30.land < 0.55,
          k + ': from 30 deg in under 0.55 s ' + JSON.stringify(r.d30));
      assert(
          !r.near.crash && (r.near.land == null || r.near.land > 0.8),
          k + ': 2 deg under the tipping point (' + near.toFixed(1) +
              ') it still floats, over 0.8 s ' + JSON.stringify(r.near));
    }
  }
}
console.log(JSON.stringify(res));
console.log(
    'wheelie drop checks passed (' + Object.keys(res).length + ' cases)');
