/**
 * @fileoverview APEX: tests for js/names.js, the word filter that the
 * server's names (api/_lib.js) and the game's shown names share.
 *
 * Runs in Node, no browser; exits with 1 if any test fails:
 *
 *     node tools/ui/names.test.js
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/core.js'));
require(path.resolve(__dirname, '../../js/names.js'));
const N = globalThis.AX.Names;
const T = {
  'rude: N4Z1 and H.i.t.l.e.r are caught': () => {
    assert.strictEqual(N.rude('N4Z1'), true);
    assert.strictEqual(N.rude('H.i.t.l.e.r'), true);
  },
  'rude: an ordinary name passes': () => {
    assert.strictEqual(N.rude('Benedikt'), false);
    assert.strictEqual(N.rude('Lea'), false);
  },
  'shown: trimmed, single spaces': () =>
      assert.strictEqual(N.shown('  Max   Mu ', 'Fahrer'), 'Max Mu'),
  'shown: a rude name is the fallback': () =>
      assert.strictEqual(N.shown('fuuuck', 'Fahrer'), 'Fahrer'),
  'shown: at most 16 characters': () =>
      assert.strictEqual(N.shown('x'.repeat(40), 'F').length, 16),
  'shown: no name, a number, one character: the fallback':
      () => {
        assert.strictEqual(N.shown(null, 'F'), 'F');
        assert.strictEqual(N.shown(42, 'F'), 'F');
        assert.strictEqual(N.shown(' a ', 'F'), 'F');
      },
  'shown: no markup characters': () =>
      assert.strictEqual(N.shown('<b>Ben</b>', 'F'), 'bBen/b'),
  'the server takes the same filter':
      () => {
        const lib = require(path.resolve(__dirname, '../../api/_lib.js'));
        assert.strictEqual(lib.rude, N.rude);
        assert.throws(() => lib.cleanName('N4Z1'));
        assert.strictEqual(lib.cleanName(' Ben '), 'Ben');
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
