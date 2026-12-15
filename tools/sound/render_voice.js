/**
 * @fileoverview Renders a bike's engine voice offline (js/audio.js's synth,
 * no browser) to a 16-bit WAV, for listening and measuring.
 *
 *     node tools/sound/render_voice.js <bikeId> <out.wav> [--rpm=6000]
 *         [--thr=1] [--sec=2] [--sweep=1800:12500:6] [--tune='{"boom":2}']
 * --sweep a:b:s  revs from a to b over s seconds (else steady at --rpm);
 * --tune merges into the bike's multi.tune (for fitting).
 * AUDIO_JS=path renders with another audio.js, e.g. an older one, to
 * compare.
 * Also usable from Node:
 *     require('./render_voice.js').render(spec, plan, sec, sr, tuneOver)
 *     -> Float32Array (mono)
 */
'use strict';
const path = require('path');
const fs = require('fs');
global.window = global;
// AUDIO_JS: another audio.js, e.g. an older one, to compare.
require(path.join(__dirname, '../../js/core.js'));
require(
    process.env.AUDIO_JS ? path.resolve(process.env.AUDIO_JS) :
                           path.join(__dirname, '../../js/audio.js'));
const AX = global.AX;

/**
 * Renders the engine voice of one bike, mono.
 * @param {!Object} spec The bike (an AX.BIKES entry).
 * @param {function(number): !Array<number>} plan Time [s] -> [rpm, throttle],
 *     asked for every block of 128 samples.
 * @param {number} sec Length [s].
 * @param {number=} sr Sample rate [Hz], default 48000.
 * @param {?Object=} tuneOver Merged into the bike's multi.tune (for fitting).
 * @return {!Float32Array} The samples.
 */
function render(spec, plan, sec, sr, tuneOver) {
  // The voices' seeds come from Math.random: fixed here, so a render can be
  // compared bit for bit.
  sr = sr || 48000;
  const R0 = Math.random;
  let q = 12345;
  Math.random = () =>
      ((q = (q * 1103515245 + 12345) % 2147483648) / 2147483648);
  const S = AX.makeEngineSynthClass();
  const syn = new S(sr, 4);
  const e = spec.engine;
  const m = e.multi;
  syn.message({
    t: 'cfg',
    i: 0,
    fire: m ? m.fire : e.fire,
    rough: m ? m.rough : e.rough,
    pipe: e.pipe,
    bright: e.bright,
    body: e.body,
    redline: spec.redline,
    kind: m ? 'multi' : e.kind,
    tune: m ? Object.assign({}, m.tune, tuneOver || {}) : e.tune,
    idle: spec.idle,
  });
  Math.random = R0;
  const n = Math.round(sec * sr);
  const out = new Float32Array(n);
  const L = new Float32Array(128);
  const R = new Float32Array(128);
  const off = [1500, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i += 128) {
    const [rpm, thr] = plan(i / sr);
    syn.message({t: 'set', v: [[rpm, thr, 0.8, 0, 0, 0, 0], off, off, off]});
    syn.render(L, R, 128);
    for (let k = 0; k < 128 && i + k < n; k++) {
      out[i + k] = 0.5 * (L[k] + R[k]);
    }
  }
  return out;
}
/**
 * Writes samples as a mono 16-bit PCM WAV; a peak above 0.9 is scaled down
 * to 0.9.
 * @param {string} file The output path.
 * @param {!Float32Array} x The samples.
 * @param {number} sr Sample rate [Hz].
 */
function wav(file, x, sr) {
  const b = Buffer.alloc(44 + x.length * 2);
  let peak = 1e-9;
  for (const v of x) {
    peak = Math.max(peak, Math.abs(v));
  }
  const g = Math.min(1, 0.9 / peak);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + x.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) {
    b.writeInt16LE(
        Math.max(-32767, Math.min(32767, Math.round(x[i] * g * 32767))),
        44 + i * 2);
  }
  fs.writeFileSync(file, b);
}
module.exports = {
  render,
  wav,
  AX,
};

if (require.main === module) {
  const a = process.argv.slice(2);
  const opt = (k, d) => {
    const x = a.find((s) => s.startsWith('--' + k + '='));
    return x ? x.split('=').slice(1).join('=') : d;
  };
  const spec = AX.BIKES[a[0]];
  const out = a[1];
  const sr = 48000;
  if (!spec || !out) {
    console.error(
        'usage: render_voice.js <bikeId> <out.wav> [--rpm= --thr= --sec= --sweep=a:b:s --tune=json]');
    process.exit(2);
  }
  const sw = opt('sweep');
  const thr = +opt('thr', 1);
  const tune = JSON.parse(opt('tune', '{}'));
  let plan;
  let sec;
  if (sw) {
    const [r0, r1, s] = sw.split(':').map(Number);
    sec = s;
    plan = (t) => [r0 + (r1 - r0) * Math.min(1, t / s), thr];
  } else {
    const rpm = +opt('rpm', 6000);
    sec = +opt('sec', 2);
    plan = () => [rpm, thr];
  }
  wav(out, render(spec, plan, sec, sr, tune), sr);
  console.log('wrote', out, sec + ' s');
}
