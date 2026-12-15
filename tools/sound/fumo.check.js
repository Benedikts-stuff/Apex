/**
 * @fileoverview Checks the FUMO 500 voice: the hand-tuned NSR500 screamer
 * voice (AX.ENGINES.nsr500, the TwoStroke physical model in js/audio.js,
 * tuned in tools/nsr500_sound.html at idle 2600 / redline 13000).
 *
 * A screamer two-stroke V4 fires four times a revolution: at 6000 rpm every
 * 2.5 ms (a four-stroke four: every 5 ms). Renders offline through
 * tools/sound/render_voice.js (no browser).
 *
 *     node tools/sound/fumo.check.js
 */
'use strict';
const assert = require('assert');
const {render, AX} = require('./render_voice.js');
const SR = 48000;
// The second half of a 2 s render at steady revs and throttle, settled.
const steady = (id, rpm, thr) =>
    render(AX.BIKES[id], () => [rpm, thr], 2, SR).subarray(SR / 2);

// The firing interval [ms]: the shortest lag (1.5 .. 6 ms) at a peak of the
// signal's match with itself that reaches 90 % of the best match. A multiple
// of the interval matches as well or a hair better (small differences between
// every other firing) but is not the beat.
function period(x) {
  const n = x.length - 600;
  const c = [];
  const l0 = Math.round(0.0015 * SR);
  const l1 = Math.round(0.006 * SR);
  for (let lag = l0; lag <= l1; lag++) {
    let s = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i < n; i += 2) {
      s += x[i] * x[i + lag];
      a += x[i] * x[i];
      b += x[i + lag] * x[i + lag];
    }
    c.push(s / Math.sqrt(a * b + 1e-12));
  }
  const best = Math.max(...c);
  for (let i = 1; i < c.length - 1; i++) {
    if (c[i] >= 0.9 * best && c[i] >= c[i - 1] && c[i] >= c[i + 1]) {
      return (l0 + i) / SR * 1000;
    }
  }
  return (l0 + c.indexOf(best)) / SR * 1000;
}
// Share of the energy above 6 kHz (a one-pole high pass), 0..1.
function hiShare(x) {
  const k = Math.exp(-2 * Math.PI * 6000 / SR);
  let lp = 0;
  let eh = 0;
  let et = 0;
  for (const v of x) {
    lp = lp * k + v * (1 - k);
    const h = v - lp;
    eh += h * h;
    et += v * v;
  }
  return eh / (et + 1e-12);
}
const spec = AX.BIKES.fumo;
assert.strictEqual(
    spec.engine, AX.ENGINES.nsr500, 'the FUMO plays Benedikt\'s nsr500 voice');
assert.strictEqual(
    spec.engine.kind, 'twostroke', 'through the TwoStroke model');
assert(
    !spec.engine.multi,
    'with no multi voice in front of it (it would take over)');
assert.deepStrictEqual(
    [spec.idle, spec.redline], [2600, 13000],
    'at the idle and redline it was tuned at');
// The firing: four times a revolution. Measured with the cylinders made even
// (cg 1, hd 0, no roughness or jitter): as tuned, the two banks differ a
// little in level and timing (cg, hd), so the voice matches itself best after
// two firings or a whole revolution.
const even = JSON.parse(JSON.stringify(spec.engine));
Object.assign(even.tune, {cg: [1, 1, 1, 1], hd: [0, 0, 0, 0], jitter: 0});
even.rough = 0;
const f =
    render(Object.assign({}, spec, {engine: even}), () => [6000, 1], 2, SR)
        .subarray(SR / 2);
const c = steady('corsa', 6000, 1);
const pf = period(f);
const pc = period(c);
const hf = hiShare(steady('fumo', 6000, 1));
const hs = hiShare(steady('saetta', 6000, 1));
// hi6k is for information only: the voice's colour is a tuning choice, not
// checked.
console.log(JSON.stringify({
  period_ms: {fumo: +pf.toFixed(3), corsa: +pc.toFixed(3)},
  hi6k: {fumo: +hf.toFixed(4), saetta: +hs.toFixed(4)},
}));
// Tolerance: 5 % of the expected interval.
assert(
    Math.abs(pf - 2.5) <= 0.125,
    'FUMO fires every 2.5 ms at 6000 rpm, measured ' + pf.toFixed(3));
assert(
    Math.abs(pc - 5.0) <= 0.25,
    'the Corsa every 5 ms, measured ' + pc.toFixed(3));
console.log('fumo voice checks passed');
