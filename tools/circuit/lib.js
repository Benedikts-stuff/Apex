/**
 * @fileoverview Shared helpers for the circuit tools. Loads exactly core.js
 * and track.js (what api/_lib.js loads), so no circuit may need browser
 * globals.
 */
'use strict';
const path = require('path');
const JS = path.resolve(__dirname, '../../js');
require(path.join(JS, 'core.js'));
require(path.join(JS, 'track.js'));
const AX = globalThis.AX;
// For AX.trackPrint only; api/_lib.js loads it too.
require(path.join(JS, 'replay.js'));
const turtleOf = AX.trackUtil.turtle;

/**
 * Returns a copy of segs in which the two straights ['S', L] at indices a and
 * b are solved so the turtle, started at (x0, z0) heading h0, ends at
 * (x0, z0). The end is linear in the two lengths, so
 * end(La, Lb) = end(0, 0) + La * ua + Lb * ub, solved as a 2x2 system.
 * Throws if a and b are not two different straights, the total turn is not
 * 360 degrees, the straights are parallel or a solved straight is shorter
 * than 10 m.
 * @param {number} x0 Start x [m].
 * @param {number} z0 Start z [m].
 * @param {number} h0 Start heading [rad].
 * @param {!Array<!Array<*>>} segs Turtle segments: ['S', length] or
 *     ['T', degrees, radius].
 * @param {number} a Index of the first straight to solve.
 * @param {number} b Index of the second straight to solve.
 * @return {!Array<!Array<*>>} The closed segments (segs is left untouched).
 */
function closeLap(x0, z0, h0, segs, a, b) {
  if (a === b || segs[a][0] !== 'S' || segs[b][0] !== 'S') {
    throw new Error(
        'closeLap: indices ' + a + ' and ' + b +
        ' must be two different straights');
  }
  const turn = segs.reduce((t, s) => t + (s[0] === 'T' ? s[1] : 0), 0);
  const off = Math.abs(Math.abs(turn) - 360);
  if (off > 0.5) {
    throw new Error(
        'closeLap: the total turn is ' + turn + ' degrees, not 360');
  }
  const end = (La, Lb) => {
    const c = segs.map((s) => s.slice());
    c[a][1] = La;
    c[b][1] = Lb;
    const P = turtleOf(x0, z0, h0, c);
    return P[P.length - 1];
  };
  const e0 = end(0, 0);
  const ea = end(100, 0);
  const eb = end(0, 100);
  const ax = (ea[0] - e0[0]) / 100;
  const az = (ea[1] - e0[1]) / 100;
  const bx = (eb[0] - e0[0]) / 100;
  const bz = (eb[1] - e0[1]) / 100;
  const det = ax * bz - az * bx;
  if (Math.abs(det) < 1e-6) {
    throw new Error(
        'closeLap: the two straights point the same way, no solution');
  }
  const rx = x0 - e0[0];
  const rz = z0 - e0[1];
  const La = (rx * bz - rz * bx) / det;
  const Lb = (ax * rz - az * rx) / det;
  if (La < 10 || Lb < 10) {
    throw new Error(
        'closeLap: a solved straight is too short (' + La.toFixed(1) + ', ' +
        Lb.toFixed(1) + ' m, at least 10)');
  }
  const out = segs.map((s) => s.slice());
  out[a][1] = La;
  out[b][1] = Lb;
  return out;
}
module.exports = {
  AX,
  closeLap,
  turtleOf,
};
