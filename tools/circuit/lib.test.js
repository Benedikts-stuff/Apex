/**
 * @fileoverview Tests for tools/circuit/lib.js.
 *
 *     node tools/circuit/lib.test.js
 */
'use strict';
const assert = require('assert');
const {closeLap, turtleOf} = require('./lib.js');

let fails = 0;
const test = (name, f) => {
  try {
    f();
    console.log('ok   ' + name);
  } catch (e) {
    fails++;
    console.log('FAIL ' + name + ': ' + e.message);
  }
};

// Four right angles of radius 20; straights 100 / 100 / 100 / x. Indices 5
// and 7 are the two straights that are solved: 6 is a turn between them, so
// they point in different directions and the 2x2 system has a solution.
const square = () => [
    ['T', 90, 20], ['S', 100], ['T', 90, 20], ['S', 100], ['T', 90, 20],
    ['S', 100], ['T', 90, 20], ['S', 60]];
test('close_square', () => {
  const segs = closeLap(0, 0, 0, square(), 5, 7);
  const P = turtleOf(0, 0, 0, segs);
  const e = P[P.length - 1];
  assert(Math.hypot(e[0], e[1]) < 0.01, 'end ' + e);
  assert(segs[5][1] >= 10 && segs[7][1] >= 10);
  assert.strictEqual(square()[5][1], 100, 'input untouched');
});
test('rejects_open_turn', () => {
  const s = square();
  s[6] = ['T', 80, 20];
  assert.throws(() => closeLap(0, 0, 0, s, 5, 7), /turn/);
});
test('rejects_short_straight', () => {
  // The opposite side is only 5 m, so the solved closing straight is too.
  const s = square();
  s[3] = ['S', 5];
  assert.throws(() => closeLap(0, 0, 0, s, 5, 7), /short|10/);
});
if (fails) process.exit(1);
