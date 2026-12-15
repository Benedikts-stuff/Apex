/**
 * @fileoverview Tests for js/pad.js: the pad family from its id, the symbol
 * per family and action. Runs in Node, no browser:
 *
 *     node tools/ui/pad.test.js        exits with 1 if any test fails
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/pad.js'));
const {Pad} = globalThis.AX;
const T = {
  'Xbox Wireless Controller is xbox': () => assert.strictEqual(
      Pad.family(
          'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'),
      'xbox'),
  'DualSense by vendor id is ps': () => assert.strictEqual(
      Pad.family('054c-0ce6-DualSense Wireless Controller'), 'ps'),
  'DualSense without a vendor (Safari) is ps': () =>
      assert.strictEqual(Pad.family('DualSense Wireless Controller'), 'ps'),
  'Pro Controller is switch': () => assert.strictEqual(
      Pad.family(
          'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'),
      'switch'),
  'Joy-Con is switch': () =>
      assert.strictEqual(Pad.family('Joy-Con L+R'), 'switch'),
  'a USB gamepad is generic': () => assert.strictEqual(
      Pad.family('USB Gamepad (Vendor: 0079 Product: 0006)'), 'generic'),
  'no id is generic': () =>
      assert.strictEqual(Pad.family(undefined), 'generic'),
  'ps throttle is R2': () =>
      assert.strictEqual(Pad.glyph('ps', 'throttle'), 'R2'),
  'switch confirm is B (the bottom button)': () =>
      assert.strictEqual(Pad.glyph('switch', 'confirm'), 'B'),
  'generic camera is Y': () =>
      assert.strictEqual(Pad.glyph('generic', 'camera'), 'Y'),
  'ps confirm is a cross, back a circle':
      () => {
        assert.strictEqual(Pad.glyph('ps', 'confirm'), '✕');
        assert.strictEqual(Pad.glyph('ps', 'back'), '○');
      },
  'every family has a symbol for every action': () => {
    assert.strictEqual(Pad.ACTIONS.length, 13);
    for (const f of ['xbox', 'ps', 'switch', 'generic']) {
      for (const a of Pad.ACTIONS) {
        assert(Pad.glyph(f, a), f + ' ' + a);
      }
    }
  },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + ': ' + e.message);
  }
}
process.exit(bad ? 1 : 0);
