/**
 * @fileoverview FUMO 500 two-stroke smoke (AX.twoStrokeSmoke): how much blue
 * smoke one pipe end gives, by revs, throttle and time since the throttle
 * shut. The rate stays within 0 - 18 a second per pipe end, the most the
 * particle pool is sized for (4 ends x 18/s x 1.6 s, 7 bikes), and smooth.
 *     node tools/fumo_smoke.check.js
 */
'use strict';
const assert = require('assert');
require('../js/core.js');
const AX = globalThis.AX;
const S = AX.twoStrokeSmoke;
assert.strictEqual(typeof S, 'function', 'AX.twoStrokeSmoke is missing');
assert(
    S(0.15, 0, 5) >= 4 * S(0.9, 1, 0),
    'idling smokes far more than full power at the top: ' + S(0.15, 0, 5) +
        ' / ' + S(0.9, 1, 0));
assert(
    S(0.6, 0, 0.3) > S(0.6, 1, 0),
    'shutting the throttle smokes more than holding it open, same revs');
assert(
    S(0.95, 1, 0) <= 3,
    'in the power band on full throttle hardly any: ' + S(0.95, 1, 0));
assert(
    S(0.15, 1, 0) > S(0.15, 0, 5) * 0.9,
    'opening up from low revs: a puff, not less');
for (const thr of [0, 0.5, 1]) {
  for (const offT of [0, 0.3, 1, 5]) {
    for (let n = 0; n <= 1.2; n += 0.01) {
      const v = S(n, thr, offT);
      assert(
          v >= 0 && v <= 18,
          'between 0 and 18 a second per pipe end (the particle pool: 4 ends x 18/s x 1.6 s, 7 bikes): ' +
              v);
      assert(
          Math.abs(S(n + 0.01, thr, offT) - v) < 2,
          'smooth over the revs at n ' + n.toFixed(2));
    }
  }
}
for (let t = 0; t < 6; t += 0.02) {
  assert(
      Math.abs(S(0.5, 0, t + 0.02) - S(0.5, 0, t)) < 2,
      'smooth after the throttle shuts at t ' + t.toFixed(2));
}
console.log('fumo smoke checks passed', [
  S(0.15, 0, 5),
  S(0.6, 0, 0.3),
  S(0.6, 1, 0),
  S(0.95, 1, 0),
].map((v) => +v.toFixed(2)).join(' / '));
