/**
 * @fileoverview Checks the TERRA 1250 voice: a port of a home-made R 1250 GS
 * synth (tools/sound/r1250gs/gen_r1250gs.cpp) to the Boxer class in
 * js/audio.js (AX.ENGINES.r1250).
 *
 * With the synth's rendered references at hand (tools/sound/r1250gs/refs/,
 * git-ignored, copied in from outside the repo; or R1250_REFS=<dir>):
 * - exact: the port, run as the synth's renderSeamlessLoop runs it
 *   (4 x 48 kHz, its seed and warm-up), gives its six loops back to the last
 *   bit of 16-bit (error under -100 dB, the largest difference one step of
 *   the 16-bit output).
 * - close: the live voice as the game runs it (48 kHz, tune.os 1), steady at
 *   each of the six points, within 1 dB of the reference loop in every octave
 *   band (63 Hz - 8 kHz) and in overall level (measured: within 0.3 dB).
 * Without the references it says SKIPPED for those two.
 *
 * Always: the voice is the TERRA's alone, idle 1100 / redline 9000; at
 * 3000 rpm the beat is even (two firings 360 degrees apart: the voice matches
 * itself after one revolution); no broken number, a sensible level; the
 * limiter's cut (every other cylinder at the redline) is heard; two voices at
 * the same revs are not one noise stream twice (each its own seed).
 *
 *     node tools/sound/terra.check.js
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {render, AX} = require('./render_voice.js');
const SR = 48000;
const T = AX.BIKES.terra;
const E = AX.ENGINES.r1250;
assert(
    T && T.engine === E && E.kind === 'boxer',
    'the TERRA plays AX.ENGINES.r1250 through the Boxer class');
for (const id in AX.BIKES) {
  if (id !== 'terra') {
    assert(AX.BIKES[id].engine !== E, 'not shared with ' + id);
  }
}
assert.deepStrictEqual(
    [T.idle, T.redline], [1100, 9000],
    'at the idle and redline the voice is made for');

// The voice on its own: rpm / throttle / cut per output sample.
function voice(sr, tune, plan, n) {
  const S = AX.makeEngineSynthClass();
  const e = new S(sr, 1);
  e.message({
    t: 'cfg',
    i: 0,
    kind: 'boxer',
    redline: 9000,
    idle: 1100,
    tune: Object.assign({}, E.tune, tune),
  });
  const v = e.v[0];
  const [r0, t0] = plan(0);
  v.rpm = v.rpmT = v.cRpm = r0;
  v.thrT = v.cThr = t0;
  return {v, n};
}
const POINTS = [
  ['idle_1100rpm', 1100, 0.02, false],
  ['low_2500rpm', 2500, 0.42, false],
  ['mid_5000rpm', 5000, 0.72, false],
  ['high_7000rpm', 7000, 0.9, false],
  ['redline_9000rpm', 9000, 1, false],
  ['limiter_9000rpm', 9000, 1, true],
];
const lim = () => {
  let cut = false;
  let sim = 9000;
  return (dt) => {
    if (!cut && sim >= 9000) {
      cut = true;
    } else if (cut && sim <= 8720) {
      cut = false;
    }
    sim += (cut ? -8500 : 10500) * dt;
    return [sim, cut];
  };
};
const smc = (x) => {
  const a = Math.abs(x);
  if (a <= 0.72) return x;
  const y = 0.72 + 0.26 * Math.tanh((a - 0.72) * 3.5);
  return x < 0 ? -y : y;
};
// The synth's renderSeamlessLoop, step for step (4 x 48 kHz, left and
// right, the loop's crossfade).
function hisLoop(rpm, thr, limit, dur = 4) {
  const {v} =
      voice(192000, {os: 1, gain: 1, seed: 0x51A7F31D}, () => [rpm, thr]);
  const L0 = lim();
  const warm = Math.trunc(1.2 * SR);
  const cyc = 120 / rpm;
  const cycles = Math.max(1, Math.round(dur / cyc));
  let loopS = Math.trunc(dur * SR);
  if (!limit) loopS = Math.round(cycles * cyc * SR);
  let ov = Math.min(Math.trunc(0.45 * SR), Math.trunc(loopS / 4));
  const ovC = Math.max(1, Math.round((ov / SR) / cyc));
  ov = Math.min(Math.trunc(loopS / 3), Math.round(ovC * cyc * SR));
  const tot = warm + loopS + ov;
  const rL = new Float64Array(tot);
  const rR = new Float64Array(tot);
  for (let i = 0; i < tot; i++) {
    if (limit) {
      const [s, c] = L0(1 / SR);
      v.igCut = c;
      v.rpmT = s;
      v.thrT = 1;
    }
    for (let o = 0; o < 4; o++) {
      v.step();
    }
    rL[i] = smc(v.L * 0.92);
    rR[i] = smc(v.R * 0.92);
  }
  const oL = rL.slice(warm, warm + loopS);
  const oR = rR.slice(warm, warm + loopS);
  for (let i = 0; i < ov; i++) {
    const t = i / ov;
    const wi = 0.5 - 0.5 * Math.cos(Math.PI * t);
    oL[i] = oL[i] * wi + rL[warm + loopS + i] * (1 - wi);
    oR[i] = oR[i] * wi + rR[warm + loopS + i] * (1 - wi);
  }
  return [oL, oR];
}
// The live voice as the game runs it: 48 kHz, tune as in core.js but at
// unity gain (the references are at the synth's own level).
function live(rpm, thr, limit, sec = 5) {
  const {v} = voice(SR, {gain: 1}, () => [rpm, thr]);
  const L0 = lim();
  const n = SR * sec;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (limit) {
      const [s, c] = L0(1 / SR);
      v.cut = c ? 1 : 0;
      v.rpmT = s;
    }
    out[i] = v.sample();
  }
  return out.subarray(Math.round(SR * 1.2));
}
const BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000];
const bands = (x) => BANDS.map((f) => {
  const w = 2 * Math.PI * f / SR;
  const al = Math.sin(w) / 2.82;
  const a0 = 1 + al;
  const b0 = al / a0;
  const a1 = -2 * Math.cos(w) / a0;
  const a2 = (1 - al) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  let e = 0;
  for (const v of x) {
    const y = b0 * (v - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    e += y * y;
  }
  return 10 * Math.log10(e / x.length + 1e-20);
});
const db = (x) => {
  let s = 0;
  for (const v of x) {
    s += v * v;
  }
  return 10 * Math.log10(s / x.length + 1e-20);
};
function readWav(f) {
  const b = fs.readFileSync(f);
  const n = (b.length - 44) / 4;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = b.readInt16LE(44 + i * 4) / 32767;
    R[i] = b.readInt16LE(46 + i * 4) / 32767;
  }
  return [L, R];
}

const REFS =
    [process.env.R1250_REFS, path.join(__dirname, 'r1250gs/refs')].find(
        (d) =>
            d && fs.existsSync(path.join(d, 'r1250gs_loop_idle_1100rpm.wav')));
const out = {
  refs: REFS || null,
  exact: {},
  close: {},
};
if (REFS) {
  for (const [nm, rpm, thr, limit] of POINTS) {
    const [L, R] = readWav(path.join(REFS, 'r1250gs_loop_' + nm + '.wav'));
    const [a, b] = hisLoop(rpm, thr, limit);
    assert.strictEqual(
        a.length, L.length,
        nm + ': loop length ' + a.length + ' vs ' + L.length);
    let e = 0;
    let p = 0;
    let mx = 0;
    for (const [x, ref] of [[a, L], [b, R]]) {
      for (let i = 0; i < ref.length; i++) {
        const q =
            Math.round(Math.max(-0.98, Math.min(0.98, x[i])) * 32767) / 32767;
        const d = q - ref[i];
        e += d * d;
        p += ref[i] * ref[i];
        mx = Math.max(mx, Math.abs(d));
      }
    }
    out.exact[nm] = {
      errDb: +(10 * Math.log10(e / p)).toFixed(1),
      maxSteps: Math.round(mx * 32767),
    };
    assert(
        out.exact[nm].errDb < -100 && out.exact[nm].maxSteps <= 1,
        nm + ': the port gives his render back (' +
            JSON.stringify(out.exact[nm]) + ')');
    const ref = L.map((v, i) => 0.5 * (v + R[i]));
    const x = live(rpm, thr, limit);
    const bR = bands(ref);
    const bX = bands(x);
    const d = bX.map((v, i) => v - bR[i]);
    out.close[nm] = {
      level: +(db(x) - db(ref)).toFixed(2),
      bandsDb: d.map((v) => +v.toFixed(1)),
    };
    assert(
        Math.abs(out.close[nm].level) < 1 && d.every((v) => Math.abs(v) < 1),
        nm + ': the live voice within 1 dB of his loop (' +
            JSON.stringify(out.close[nm]) + ')');
  }
} else {
  console.log(
      '\n*** SKIPPED: the exact and close checks (his references are not here: tools/sound/r1250gs/refs/ or R1250_REFS) ***\n');
}

// Even beat at 3000 rpm: the match after one revolution (20 ms) close to
// that after two.
const match = (x, lag) => {
  const L = Math.round(lag * SR);
  const n = x.length - L;
  let s = 0;
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i += 2) {
    s += x[i] * x[i + L];
    a += x[i] * x[i];
    b += x[i + L] * x[i + L];
  }
  return s / Math.sqrt(a * b + 1e-12);
};
const s3 = render(T, () => [3000, 0.6], 3, SR).subarray(SR);
out.even = +(match(s3, 0.02) / match(s3, 0.04)).toFixed(3);
assert(out.even > 0.8, 'an even beat at 3000 rpm (' + out.even + ')');
const x6 = render(T, () => [6000, 1], 2, SR).subarray(SR / 2);
let pk = 0;
let nan = 0;
for (const v of x6) {
  if (!Number.isFinite(v)) nan++;
  pk = Math.max(pk, Math.abs(v));
}
out.peak6000 = +pk.toFixed(3);
assert(
    !nan && pk > 0.05 && pk < 1,
    'a sound of sensible level at 6000 rpm (peak ' + pk.toFixed(3) + ', NaN ' +
        nan + ')');
// The limiter: with the spark cut the voice drops (every other cylinder at
// the redline), without it not.
const steady = live(9000, 1, false, 2.4);
const bounce = live(9000, 1, true, 2.4);
out.limiterDb = +(db(bounce) - db(steady)).toFixed(2);
assert(out.limiterDb < -0.3, 'the limiter is heard (' + out.limiterDb + ' dB)');
// Each voice its own noise: two TERRAs at the same revs and throttle are two
// engines, not one stream twice (the difference of the two against the
// voice: the same seed gives no difference at all, -Infinity dB).
{
  const a = live(3000, 0.5, false, 1.4);
  const b = live(3000, 0.5, false, 1.4);
  let d = 0;
  let p = 0;
  for (let i = 0; i < a.length; i++) {
    d += (a[i] - b[i]) ** 2;
    p += a[i] * a[i];
  }
  out.twoVoicesDb = +(10 * Math.log10(d / p + 1e-30)).toFixed(1);
  assert(
      out.twoVoicesDb > -30,
      'two voices are not the same noise (their difference ' + out.twoVoicesDb +
          ' dB under the voice)');
}
console.log(JSON.stringify(out));
console.log(
    REFS ? 'terra voice checks passed' :
           'terra voice checks passed (exact and close SKIPPED)');
