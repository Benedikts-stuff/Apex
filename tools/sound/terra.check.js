/* TERRA 1250 voice: its own boxer twin on the per-cylinder voice (js/core.js AX.BIKES.terra.engine.multi). A boxer's two cylinders fire 360
   degrees apart: an even beat, one firing a revolution (the Duetto's 90-degree V2 fires 270 and 450 degrees apart: an uneven one). Deeper and
   lazier than the Duetto: a lower spectral centroid at the same revs and load. The redline at 9000.
     node tools/sound/terra.check.js */
'use strict';
const assert = require('assert');
const { render, AX } = require('./render_voice.js');
const SR = 48000;
const steady = (spec, rpm, thr) => render(spec, () => [rpm, thr], 2, SR).subarray(SR / 2);      // the second half of 2 s, settled
/* the normalised match of the signal with itself after lag seconds */
function match(x, lag) {
  const L = Math.round(lag * SR), n = x.length - L; let s = 0, a = 0, b = 0;
  for (let i = 0; i < n; i += 2) { s += x[i] * x[i + L]; a += x[i] * x[i]; b += x[i + L] * x[i + L]; }
  return s / Math.sqrt(a * b + 1e-12);
}
/* the spectral centroid [Hz] from the energy in octave-wide one-pole bands (cheap, enough to compare two voices) */
function centroid(x) {
  let lo = 0, prev = 0, num = 0, den = 0;
  for (const f of [125, 250, 500, 1000, 2000, 4000, 8000]) {
    const k = Math.exp(-2 * Math.PI * f / SR); let lp = 0, e = 0;
    for (const v of x) { lp = lp * k + v * (1 - k); e += lp * lp; }
    const band = Math.max(0, e - prev); num += band * Math.sqrt(lo * f || f / 2); den += band; prev = e; lo = f;
  }
  return num / (den + 1e-12);
}
const T = AX.BIKES.terra, D = AX.BIKES.duetto;
assert(T && T.engine && T.engine.multi, 'the TERRA has a voice of its own (engine.multi)');
for (const id in AX.BIKES) if (id !== 'terra') assert(AX.BIKES[id].engine !== T.engine, 'not shared with ' + id);
assert.deepStrictEqual(T.engine.multi.fire, [0, 0.5], 'two firings 360 degrees apart');
assert.strictEqual(T.redline, 9000, 'redline 9000');
// the beat at 3000 rpm (a revolution: 20 ms): even - the voice matches itself after one revolution nearly as well as after two (the two
// cylinders differ a little on purpose, cg / hd; the Duetto's uneven beat does not match itself after one revolution at all)
const even = (spec) => { const x = steady(spec, 3000, 0.6); return match(x, 0.02) / match(x, 0.04); };
const eT = even(T), eD = even(D);
// deeper: the centroid at 5000 rpm, full throttle
const cT = centroid(steady(T, 5000, 1)), cD = centroid(steady(D, 5000, 1));
console.log(JSON.stringify({ evenness_1rev_over_2rev: { terra: +eT.toFixed(3), duetto: +eD.toFixed(3) }, centroid_hz_5000: { terra: Math.round(cT), duetto: Math.round(cD) } }));
assert(eT > 0.8, 'TERRA: an even beat (' + eT.toFixed(3) + ')');
assert(eT > eD, 'TERRA more even than the Duetto (' + eT.toFixed(3) + ' vs ' + eD.toFixed(3) + ')');
assert(cT < cD, 'TERRA deeper than the Duetto (' + Math.round(cT) + ' vs ' + Math.round(cD) + ' Hz)');
const x = steady(T, 6000, 1); let pk = 0, nan = 0; for (const v of x) { if (!Number.isFinite(v)) nan++; pk = Math.max(pk, Math.abs(v)); }
assert(!nan && pk > 0.01 && pk < 4, 'a sound of sensible level (peak ' + pk.toFixed(3) + ')');
console.log('terra voice checks passed');
