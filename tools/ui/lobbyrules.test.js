/* APEX: tests for js/lobbyrules.js (when a lobby race ends: 45 s after the first finisher, or at its cap). Runs in Node, no browser:
     node tools/ui/lobbyrules.test.js        exits with 1 if any test fails */
'use strict';
const assert = require('node:assert'), path = require('path');
require(path.resolve(__dirname, '../../js/core.js')); require(path.resolve(__dirname, '../../js/lobbyrules.js'));
const R = globalThis.AX.LobbyRules;
const T = {
  'the grace after the first finisher is 45 s': () => assert.strictEqual(R.GRACE_S, 45),
  'cap: bronze 100 s, 3 laps: 600 s': () => assert.strictEqual(R.cap(100, 3), 600),
  'endAt: first finisher at 70 s, cap 600: 45 s later, 115 s': () => assert.strictEqual(R.endAt({ startAt: 0, firstFinAt: 70000, capS: 600 }), 115000),
  'endAt: first finisher at 590 s, cap 600: the cap, 600 s': () => assert.strictEqual(R.endAt({ startAt: 0, firstFinAt: 590000, capS: 600 }), 600000),
  'endAt: nobody finished: the cap, 600 s': () => assert.strictEqual(R.endAt({ startAt: 0, firstFinAt: null, capS: 600 }), 600000),
  'endAt: on the server clock from the start': () => assert.strictEqual(R.endAt({ startAt: 1e12, firstFinAt: 1e12 + 70000, capS: 600 }), 1e12 + 115000)
};
let bad = 0; for (const [n, f] of Object.entries(T)) { try { f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message); } }
process.exit(bad ? 1 : 0);
