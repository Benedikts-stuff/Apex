/* FUMO 500 voice (Task 7): a screamer two-stroke V4 fires four times a revolution - at 6000 rpm every 2.5 ms (a four-stroke four: 5 ms) -
   and has no more broadband noise above 6 kHz than the Saetta's voice (Benedikt hears added noise as a hiss).
     node tools/sound/fumo.check.js */
'use strict';
const assert = require('assert');
const { render, AX } = require('./render_voice.js');
const SR = 48000;
const steady = (id, rpm, thr) => render(AX.BIKES[id], () => [rpm, thr], 2, SR).subarray(SR / 2);      // the second half of 2 s, settled

/* the firing interval: the shortest lag (ms, 1.5 .. 6) at a peak of the signal's match with itself that reaches 90 % of the best match
   (a multiple of the interval matches as well or a hair better - small differences between every other firing - but is not the beat) */
function period(x) {
  const n = x.length - 600, c = [], l0 = Math.round(0.0015 * SR), l1 = Math.round(0.006 * SR);
  for (let lag = l0; lag <= l1; lag++) {
    let s = 0, a = 0, b = 0; for (let i = 0; i < n; i += 2) { s += x[i] * x[i + lag]; a += x[i] * x[i]; b += x[i + lag] * x[i + lag]; }
    c.push(s / Math.sqrt(a * b + 1e-12));
  }
  const best = Math.max(...c);
  for (let i = 1; i < c.length - 1; i++) if (c[i] >= 0.9 * best && c[i] >= c[i - 1] && c[i] >= c[i + 1]) return (l0 + i) / SR * 1000;
  return (l0 + c.indexOf(best)) / SR * 1000;
}
/* share of the energy above 6 kHz (a one-pole high pass) */
function hiShare(x) {
  const k = Math.exp(-2 * Math.PI * 6000 / SR); let lp = 0, eh = 0, et = 0;
  for (const v of x) { lp = lp * k + v * (1 - k); const h = v - lp; eh += h * h; et += v * v; }
  return eh / (et + 1e-12);
}
const f = steady('fumo', 6000, 1), c = steady('corsa', 6000, 1), s = steady('saetta', 6000, 1);
const pf = period(f), pc = period(c), hf = hiShare(f), hs = hiShare(s);
console.log(JSON.stringify({ period_ms: { fumo: +pf.toFixed(3), corsa: +pc.toFixed(3) }, hi6k: { fumo: +hf.toFixed(4), saetta: +hs.toFixed(4) } }));
assert(Math.abs(pf - 2.5) <= 0.125, 'FUMO fires every 2.5 ms at 6000 rpm, measured ' + pf.toFixed(3));
assert(Math.abs(pc - 5.0) <= 0.25, 'the Corsa every 5 ms, measured ' + pc.toFixed(3));
assert(hf <= hs * 1.05, 'no more noise above 6 kHz than the Saetta: ' + hf.toFixed(4) + ' vs ' + hs.toFixed(4));
console.log('fumo voice checks passed');
