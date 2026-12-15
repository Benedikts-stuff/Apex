/**
 * @fileoverview Tests for js/warm.js: when the loading screen may go (the
 * frame times steady against the machine's own median, at least minMs, at
 * most capMs). Runs in Node, no browser:
 *
 *     node tools/ui/warm.test.js    exits with 1 if any test fails
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
require(path.resolve(__dirname, '../../js/warm.js'));
const {Warm} = globalThis.AX;

// Feeds a meter frame times [ms] one after the other from t = 0. Returns its
// answer, or null if the frames ran out first.
const run = (dts, minMs = 1500, capMs = 15000) => {
  const m = Warm.meter(0, minMs, capMs);
  let t = 0;
  let r = m.frame(0);
  for (const d of dts) {
    if (r) return r;
    t += d;
    r = m.frame(t);
  }
  return r;
};
const many = (n, f) => Array.from({length: n}, (_, i) => f(i));
const T = {
  'a fast machine at 60 Hz: steady after 30 frames, but not before 1.5 s':
      () => {
        const r = run(many(200, () => 16.7));
        assert.strictEqual(r.reason, 'stable');
        assert.ok(r.ms >= 1500 && r.ms < 1600, 'ms ' + r.ms);
        assert.ok(Math.abs(r.median - 16.7) < 0.05, 'median ' + r.median);
      },
  'a slow machine (SwiftShader, 140 ms a frame, a little jitter) is steady, not capped':
      () => {
        const r = run(many(200, (i) => 140 + (i % 5) * 6));
        assert.strictEqual(r.reason, 'stable');
        assert.ok(r.ms < 6000, 'ms ' + r.ms);
      },
  'hitches keep it up until 30 frames in a row are clean': () => {
    const dts =
        [300].concat(many(29, () => 16.7), [120], many(200, () => 16.7));
    const r = run(dts, 0);
    assert.strictEqual(r.reason, 'stable');
    const at = 300 + 29 * 16.7 + 120 + 30 * 16.7;
    assert.ok(Math.abs(r.ms - at) < 2, 'ms ' + r.ms + ' vs ' + at);
  },
  'one missed refresh at 60 Hz is no hitch; two are': () => {
    assert.ok(Warm.steady(many(29, () => 16.7).concat([33.4])));
    assert.ok(!Warm.steady(many(29, () => 16.7).concat([50.1])));
  },
  'a 150 ms hitch every other frame never settles: the cap at 15 s': () => {
    const r = run(many(2000, (i) => (i % 2 ? 166.7 : 16.7)));
    assert.strictEqual(r.reason, 'cap');
    assert.ok(r.ms >= 15000 && r.ms < 15200, 'ms ' + r.ms);
  },
  'the first frame only sets the clock (the extra pictures before it take long)':
      () => {
        const m = Warm.meter(0, 0, 15000);
        assert.strictEqual(m.frame(900), null);
        let t = 900;
        let r = null;
        for (let i = 0; i < 29; i++) {
          t += 16.7;
          r = m.frame(t);
        }
        assert.strictEqual(r, null, '29 frame times: not yet');
        t += 16.7;
        r = m.frame(t);
        assert.strictEqual(r.reason, 'stable');
        assert.strictEqual(r.frames, 31);
      },
  'the median of an even window is the mean of the middle two': () => {
    assert.strictEqual(Warm.median([1, 4, 2, 3]), 2.5);
    assert.strictEqual(Warm.median([]), 0);
  },
};
let bad = 0;
for (const [name, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + name);
  } catch (e) {
    bad++;
    console.log('FAIL ' + name + '\n     ' + e.message);
  }
}
process.exit(bad ? 1 : 0);
