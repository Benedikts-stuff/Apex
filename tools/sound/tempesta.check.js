/**
 * @fileoverview Checks the TEMPESTA GP voice: its own MotoGP V4
 * (AX.ENGINES.gpV4 in js/core.js, the Multi voice in js/audio.js), not the
 * Strada's.
 *
 * Measured against the Strada through the same scenes as the listening
 * samples (tools/sound/tempesta_samples.js, the game's mix): louder on the
 * throttle, rawer (more of it above 2 kHz), not a twin, a higher ceiling, a
 * hard limiter (every cylinder cut, a deep beat at its own clock), more big
 * bangs on the overrun, a volley at every downshift and none when the revs
 * jump (a new rider in the slot), and the Strada's own voice unchanged.
 *
 *     node tools/sound/tempesta.check.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const T = require('./tempesta_samples.js');
const AX = global.AX;
const SR = T.SR;
const rms = (x) => {
  let e = 0;
  for (const v of x) {
    e += v * v;
  }
  return e / x.length;
};
const dB = (e) => 10 * Math.log10(e + 1e-12);
const seg = (x, a, b) => x.subarray(Math.round(a * SR), Math.round(b * SR));
const hiShare = (x, fc) => {
  const k = Math.exp(-2 * Math.PI * fc / SR);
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
};
// Bangs: 2 ms windows 14 dB over the median of the 100 ms around them.
const bangs = (x) => {
  const w = 96;
  const e = [];
  for (let i = 0; i + w <= x.length; i += w) {
    e.push(rms(x.subarray(i, i + w)));
  }
  let c = 0;
  let last = -99;
  for (let i = 25; i < e.length - 25; i++) {
    const s = e.slice(i - 25, i + 25).sort((a, b) => a - b);
    if (e[i] > s[25] * 25 && i - last > 10) {
      c++;
      last = i;
    }
  }
  return c;
};
// Depth of the envelope's beat on the limiter: the 90th over the 10th
// percentile of 1 ms levels [dB].
const beat = (x) => {
  const w = 48;
  const e = [];
  for (let i = 0; i + w <= x.length; i += w) {
    e.push(Math.sqrt(rms(x.subarray(i, i + w))));
  }
  e.sort((a, b) => a - b);
  return 20 * Math.log10(e[e.length * 0.9 | 0] / e[e.length * 0.1 | 0]);
};
const scene = (id, name, sec) => {
  const [L, R] = T.play(AX.BIKES[id], sec, T.SCENES[name].f, 0);
  T.mix(L, R);
  return L.map((v, i) => 0.5 * (v + R[i]));
};

const tp = AX.BIKES.tempesta;
const sd = AX.BIKES.strada;
assert.strictEqual(
    tp.engine, AX.ENGINES.gpV4,
    'the TEMPESTA plays its own voice, AX.ENGINES.gpV4');
assert.notStrictEqual(tp.engine, sd.engine, 'not the Strada\'s');
assert.deepStrictEqual(
    sd.engine.multi.fire, [0, 0.125, 0.4028, 0.5278],
    'the Strada keeps its twin-pulse firing order');
assert(
    !('blip' in sd.engine.multi.tune) && !('limHz' in sd.engine.multi.tune),
    'and none of the new knobs');
const f = tp.engine.multi.fire;
const gaps = f.map((v, k) => ((f[(k + 1) % f.length] - v + 1) % 1) * 720);
assert(
    Math.max(...gaps) - Math.min(...gaps) >= 150,
    'an uneven firing order: the gaps (' +
        gaps.map((g) => g.toFixed(0)).join('-') + '°) far apart');
assert(
    tp.engine.multi.tune.revTop > 0.1,
    'a higher ceiling than the rev counter (revTop)');

// Not a twin (a first try with close firing pairs sounded like the Duetto):
// the engine orders 0.5, 1 and 1.5 against 2 and 4 of a steady full-throttle
// render at 12000 rpm (the Duetto at the same share of its redline), counted
// at the revs the voice sounds at (revTop).
{
  const {render} = require('./render_voice.js');
  const twin = (spec, rpm) => {
    const x = render(spec, () => [rpm, 1], 3, SR).subarray(SR);
    const rt = (spec.engine.multi.tune.revTop || 0);
    const q = Math.min(1, Math.max(0, (rpm / spec.redline - 0.35) / 0.65));
    const f0 = rpm / 60 * (1 + rt * q * q * (3 - 2 * q));
    const a = {};
    for (const o of [0.5, 1, 1.5, 2, 4]) {
      let re = 0;
      let im = 0;
      const w = 2 * Math.PI * f0 * o / SR;
      for (let i = 0; i < x.length; i++) {
        re += x[i] * Math.cos(w * i);
        im += x[i] * Math.sin(w * i);
      }
      a[o] = re * re + im * im;
    }
    return 10 * Math.log10((a[0.5] + a[1] + a[1.5]) / (a[2] + a[4]));
  };
  const tT = twin(tp, 12000);
  const tD =
      twin(AX.BIKES.duetto, 12000 * AX.BIKES.duetto.redline / tp.redline);
  console.log(JSON.stringify(
      {twinDb: {tempesta: +tT.toFixed(1), duetto: +tD.toFixed(1)}}));
  assert(
      tT < tD - 6,
      'the TEMPESTA does not sound like a twin: ' + tT.toFixed(1) +
          ' dB against the Duetto\'s ' + tD.toFixed(1));
}

const r = {};
for (const id of ['strada', 'tempesta']) {
  const rev = scene(id, '2_hochdrehen', 6.5);
  const off = scene(id, '3_gaswegnehmen', 7);
  r[id] = {
    onDb: dB(rms(seg(off, 0.5, 2))),
    hi2k: hiShare(seg(rev, 0.7, 2.2), 2000),
    beatDb: beat(seg(rev, 2.8, 4.3)),
    bangs: bangs(seg(off, 2.1, 6.5)),
    peak: off.reduce((a, v) => Math.max(a, Math.abs(v)), 0),
  };
}
console.log(
    JSON.stringify(r, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
assert(
    r.tempesta.onDb > r.strada.onDb + 1.5,
    'louder on the throttle, after the game\'s compressor (' +
        r.tempesta.onDb.toFixed(1) + ' against ' + r.strada.onDb.toFixed(1) +
        ' dB)');
assert(
    r.tempesta.hi2k > r.strada.hi2k * 1.6,
    'rawer: more of it above 2 kHz revving up');
assert(
    r.tempesta.beatDb > 10,
    'a hard limiter: a deep beat (' + r.tempesta.beatDb.toFixed(1) + ' dB)');
assert(
    r.tempesta.bangs > r.strada.bangs,
    'more big bangs off the throttle and on the downshifts (' +
        r.tempesta.bangs + ' against ' + r.strada.bangs + ')');
assert(
    r.tempesta.peak < 0.75,
    'and the loudest bang still clear of full scale in the game (tune.peak): ' +
        r.tempesta.peak.toFixed(2));

// The downshift volley: set off by every downshift in the overrun scene, and
// not by a jump of the revs (another rider taking the slot).
{
  const S = AX.makeEngineSynthClass();
  const m = tp.engine.multi;
  const f3 = T.SCENES['3_gaswegnehmen'].f;
  const off = [1500, 0, 0, 0, 0, 0];
  const L = new Float32Array(128);
  const R = new Float32Array(128);
  const syn = new S(SR, 4);
  syn.message({
    t: 'cfg',
    i: 0,
    fire: m.fire,
    rough: m.rough,
    redline: tp.redline,
    kind: 'multi',
    tune: m.tune,
    idle: tp.idle,
  });
  const st = {};
  const st2 = {};
  let gear = 3;
  let was = false;
  const shifts = [];
  const trig = [];
  for (let i = 0; i < 7 * SR; i += 128) {
    const t = i / SR;
    const s = f3(t, st, tp);
    if (st.gear !== gear) {
      shifts.push(t);
      gear = st.gear;
    }
    syn.message({
      t: 'set',
      v: [[s.rpm, s.thr, 0.8, 0, 0, s.pop || 0, 0], off, off, off],
    });
    syn.render(L, R, 128);
    const b = syn.v[0].blipT > 0;
    if (b && !was) trig.push(t);
    was = b;
  }
  assert.strictEqual(shifts.length, 3, 'three downshifts in the scene');
  assert.strictEqual(
      trig.length, 3,
      'three volleys (' + trig.map((t) => t.toFixed(2)).join(', ') + ')');
  shifts.forEach(
      (t, k) => assert(
          Math.abs(trig[k] - t) < 0.05,
          'the volley on the downshift at ' + t.toFixed(2) + ' s'));
  const syn2 = new S(SR, 4);
  syn2.message({
    t: 'cfg',
    i: 1,
    fire: m.fire,
    rough: m.rough,
    redline: tp.redline,
    kind: 'multi',
    tune: m.tune,
    idle: tp.idle,
  });
  let any = false;
  for (let i = 0; i < SR; i += 128) {
    const rpm = i < SR / 2 ? 5000 : 13000;
    syn2.message({t: 'set', v: [off, [rpm, 0, 0.4, 0, 0, 0], off, off]});
    syn2.render(L, R, 128);
    any = any || syn2.v[1].blipT > 0;
  }
  assert(
      !any,
      'no volley when the revs jump at once (another rider in this voice\'s slot)');
}
console.log('tempesta voice checks passed');
