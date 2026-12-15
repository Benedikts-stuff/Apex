/**
 * @fileoverview Checks that wheelie control catches the pop.
 *
 * Riding neutral on the throttle with the front a little up, then snapping
 * the weight back, kicks the front up (as.kick) faster than wheelie control
 * can stop it. Taking the drive away only down to none is not enough: the
 * pop alone carries the front over the tipping point and loops it, on every
 * level, keys and pad. So wheelie control keeps cutting past no drive
 * (WC_PULL in js/physics.js): the front pops above the level's height and
 * comes back down. This check proves no loop on any level, the pop height
 * per level, and the held heights on level 2.
 *
 *     node tools/phys/wckick.check.js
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
const KEYS = {
  analog: false,
  steerAnalog: false,
  leanAssist: true,
  autoHang: true,
};
const SCEN = {
  neutral: () => ({bodyY: 0}),
  back: () => ({bodyY: -1}),
  // Neutral, front a little up, then the weight snapped back.
  kick: (t) => ({bodyY: t > 1 ? -1 : 0}),
  // The same kick again and again.
  kickRep: (t) => ({bodyY: t > 1 && (t % 0.6) < 0.45 ? -1 : 0}),
};
// How far over its own height the front may pop on each level [deg].
const PEAK_MAX = {
  1: 40,
  2: 30,
  3: 25,
};
// The heights level 2 holds [deg]; the kick fix must not change them.
const STEADY = {
  2: {neutral: [3, 8], back: [14, 22]},
};

const peaks = {};
const crashes = [];
for (const wc of [1, 2, 3]) {
  L.ENGINES.alt.make = (id, trk) => new AX.Bike(
      AX.BIKES[id], trk,
      {assist: AX.makeAssist('sport', {wc}), isPlayer: true});
  for (const b of BIKES) {
    for (const v0 of [8, 20]) {
      for (const [n, f] of Object.entries(SCEN)) {
        for (const pad of [false, true]) {
          const o = L.run('alt', b, {
            v0,
            T: 8,
            script: (t) =>
                Object.assign({}, pad ? {} : KEYS, {throttle: 1}, f(t)),
          });
          const p = Math.max(...o.tr.map((e) => e.pitch * DEG));
          const k = 'wc' + wc + ' ' + n + ' ' + (pad ? 'pad' : 'keys');
          peaks[k] = Math.max(peaks[k] || 0, +p.toFixed(1));
          if (o.crash) crashes.push([k, b, v0, o.crash.type + '@' + o.crash.t]);
        }
      }
    }
  }
}
console.log(JSON.stringify(peaks));
assert.deepStrictEqual(
    crashes, [],
    'wheelie control on: full throttle, however the weight is thrown, never loops it');
for (const [k, p] of Object.entries(peaks)) {
  assert(
      p <= PEAK_MAX[k[2]],
      k + ': the pop stays within ' + PEAK_MAX[k[2]] + ' deg (' + p + ')');
}
for (const [n, [lo, hi]] of Object.entries(STEADY[2])) {
  const p = peaks['wc2 ' + n + ' keys'];
  assert(
      p >= lo && p <= hi,
      'wc2 ' + n + ' keys: held at ' + p + ' deg, as before (' + lo + '-' + hi +
          ')');
}
console.log('wheelie control kick checks passed');
