/**
 * @fileoverview Listening samples: the STRADA V4 against the TEMPESTA GP (its
 * own MotoGP voice, AX.ENGINES.gpV4), rendered offline through js/audio.js's
 * synth.
 *
 * Four scenes, each the Strada first and then the TEMPESTA, with the same
 * signals the game sends (js/game.js sound.update, js/physics.js):
 * 1. idle (and two short blips of the throttle);
 * 2. revving from idle to the limiter, held there;
 * 3. shutting the throttle at speed, a backfire and three downshifts on the
 *    brakes;
 * 4. a pass-by in 3rd and 4th, seen from the side of the road (level, pan and
 *    Doppler as for an AI rider).
 * Both bikes at their own idle, redline and gearing; the mix as in the game
 * (engine bus 0.9, the master compressor -14 dB / 4:1, volume 80 %), one fixed
 * gain for every file (no normalising: the louder bike is louder).
 *
 * Usage:
 *     node tools/sound/tempesta_samples.js <outDir>
 * writes <outDir>/1_leerlauf.wav ... 4_vorbeifahrt.wav, alle.wav (and .mp3
 * when ffmpeg is there).
 */
'use strict';
const path = require('path');
const fs = require('fs');
const cp = require('child_process');
global.window = global;
require(path.join(__dirname, '../../js/core.js'));
require(path.join(__dirname, '../../js/audio.js'));
// SR: the sample rate [Hz]; BLK: the synth's block [samples].
const AX = global.AX;
const SR = 48000;
const BLK = 128;

// Eases a toward b at rate k [1/s] over dt [s].
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

/**
 * Renders one bike through one scene with the game's engine synth.
 * @param {!Object} spec The bike (AX.BIKES entry: engine, idle, redline).
 * @param {number} sec Length [s].
 * @param {function(number, !Object, !Object): !Object} scene Called every 128
 *     samples as scene(t, st, spec) and returns {rpm, thr, cut, pop, vol,
 *     pan}; st keeps the scene's state (the revs).
 * @param {number} slot The synth voice (0..3) the bike plays on.
 * @return {!Array<!Float32Array>} The left and right channels.
 */
function play(spec, sec, scene, slot) {
  // Fixed seeds: the same file every time.
  const R0 = Math.random;
  let q = 12345;
  Math.random = () =>
      ((q = (q * 1103515245 + 12345) % 2147483648) / 2147483648);
  const S = AX.makeEngineSynthClass();
  const syn = new S(SR, 4);
  const e = spec.engine;
  const m = e.multi;
  syn.message({
    t: 'cfg',
    i: slot,
    fire: m ? m.fire : e.fire,
    rough: m ? m.rough : e.rough,
    pipe: e.pipe,
    bright: e.bright,
    body: e.body,
    redline: spec.redline,
    kind: m ? (m.kind || 'multi') : e.kind,
    tune: m ? m.tune : e.tune,
    idle: spec.idle,
  });
  const n = Math.round(sec * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const bl = new Float32Array(BLK);
  const br = new Float32Array(BLK);
  const off = [1500, 0, 0, 0, 0, 0];
  const st = {rpm: spec.idle};
  for (let i = 0; i < n; i += BLK) {
    const s = scene(i / SR, st, spec);
    const v = [off, off, off, off];
    v[slot] = [
      s.rpm,
      s.thr,
      s.vol == null ? 0.8 : s.vol,
      s.pan || 0,
      s.cut ? 1 : 0,
      s.pop || 0,
      0,
    ];
    syn.message({t: 'set', v});
    syn.render(bl, br, BLK);
    for (let k = 0; k < BLK && i + k < n; k++) {
      L[i + k] = bl[k];
      R[i + k] = br[k];
    }
  }
  Math.random = R0;
  return [L, R];
}

// Free revving in neutral: up with the throttle, back down without; the
// limiter as physics.js holds it (rpmT 0.985 .. 1.005 of the redline, cut).
function freeRev(t, st, spec, thr, dt) {
  const rl = spec.redline;
  let rpmT = st.rpmT == null ? spec.idle : st.rpmT;
  rpmT += thr > 0.05 ? thr * rl * 1.1 * dt : -(rpmT - spec.idle) * 2.4 * dt;
  rpmT = Math.max(spec.idle, Math.min(rl, rpmT));
  st.rpmT = rpmT;
  const lim = rpmT >= rl && thr > 0.3;
  const tgt = lim ? rl * (0.985 + 0.02 * Math.sin(t * 70)) : rpmT;
  st.rpm = damp(st.rpm, tgt, 22, dt);
  return {rpm: st.rpm, thr, cut: lim};
}
const DT = BLK / SR;
/**
 * The scenes by file name: {sec: length [s], f: as play's scene}.
 * @const {!Object<string, !Object>}
 */
const SCENES = {
  '1_leerlauf': {
    sec: 5,
    f: (t, st, sp) => freeRev(
        t, st, sp, (t > 2.6 && t < 2.78) || (t > 3.6 && t < 3.75) ? 0.7 : 0,
        DT),
  },
  '2_hochdrehen': {
    sec: 6.5,
    f: (t, st, sp) => freeRev(t, st, sp, t > 0.6 && t < 4.4 ? 1 : 0, DT),
  },
  // 4th gear, full throttle from 60 % of the revs to 93 %, throttle shut (a
  // backfire, as game.js sends it), braking at 9 m/s² with downshifts to 3rd,
  // 2nd and 1st (physics.js: down when the revs in the lower gear are under
  // 82 %); engine braking, the revs follow the wheel.
  '3_gaswegnehmen': {
    sec: 7,
    f: (t, st, sp) => {
      const g = sp.gears;
      const rl = sp.redline;
      if (st.v == null) {
        st.v = g[3] * 0.6;
        st.gear = 3;
        st.shiftT = 0;
        st.rpm = rl * 0.6;
      }
      const thr = t < 2 ? 1 : 0;
      if (t < 2) {
        st.v = Math.min(g[3] * 0.93, st.v + 6 * DT);
      } else if (t > 2.15) {
        st.v = Math.max(g[0] * 0.3, st.v - 9 * DT);
      }
      if (st.gear > 0 && st.v / g[st.gear - 1] < 0.82 && t > 2.4) {
        st.gear--;
        st.shiftT = 0.1;
      }
      st.shiftT = Math.max(0, st.shiftT - DT);
      const n = Math.max(sp.idle / rl, st.v / g[st.gear]);
      st.rpm =
          damp(st.rpm, Math.min(n, 1.03) * rl, st.shiftT > 0 ? 30 : 22, DT);
      return {rpm: st.rpm, thr, pop: t >= 2 && t < 2 + DT ? 0.55 : 0};
    },
  },
  // An AI rider on full throttle in 3rd and 4th along the road, 6 m to the
  // side, passing the listener at about 2.8 s; level, pan and Doppler as in
  // game.js.
  '4_vorbeifahrt': {
    sec: 6,
    f: (t, st, sp) => {
      const g = sp.gears;
      const rl = sp.redline;
      if (st.v == null) {
        st.v = g[2] * 0.62;
        st.gear = 2;
        st.shiftT = 0;
        st.x = 0;
        st.rpm = rl * 0.62;
        st.x0 = null;
      }
      st.v += (7.5 - 0.0012 * st.v * st.v) * DT;
      st.x += st.v * DT;
      if (st.v / g[st.gear] > 0.972 && st.gear < g.length - 1) {
        st.gear++;
        st.shiftT = 0.06;
      }
      st.shiftT = Math.max(0, st.shiftT - DT);
      const n = Math.max(sp.idle / rl, st.v / g[st.gear]);
      st.rpm =
          damp(st.rpm, Math.min(n, 1.03) * rl, st.shiftT > 0 ? 30 : 22, DT);
      if (st.x0 == null) st.x0 = st.x;
      const x = st.x - st.x0 - st.v * 2.8;
      const d = Math.hypot(x, 6);
      const vol = 0.62 / (1 + (d / 11) * (d / 11));
      const pan = Math.max(-0.85, Math.min(0.85, x / 30));
      const dop =
          1 + Math.max(-0.12, Math.min(0.12, -st.v * x / (d + 0.5) / 343));
      return {rpm: st.rpm * dop, thr: 1, cut: st.shiftT > 0, vol, pan};
    },
  },
};

/**
 * Applies the game's mix in place: engine bus 0.9 into the master compressor
 * (WebAudio DynamicsCompressor defaults: knee 30 dB; -14 dB, 4:1, attack 4 ms,
 * release 180 ms), volume 0.8².
 * @param {!Float32Array} L The left channel.
 * @param {!Float32Array} R The right channel.
 */
function mix(L, R) {
  const thr = -14;
  const ratio = 4;
  const knee = 30;
  const aA = Math.exp(-1 / (0.004 * SR));
  const aR = Math.exp(-1 / (0.18 * SR));
  let env = -120;
  const gainDb = (x) => {
    const lo = thr - knee / 2;
    const hi = thr + knee / 2;
    if (x <= lo) return 0;
    if (x >= hi) return (thr + (x - thr) / ratio) - x;
    const k = x - lo;
    return (1 / ratio - 1) * k * k / (2 * knee);
  };
  for (let i = 0; i < L.length; i++) {
    const l = L[i] * 0.9;
    const r = R[i] * 0.9;
    const lv = 20 * Math.log10(Math.max(Math.abs(l), Math.abs(r)) + 1e-9);
    env = lv > env ? aA * env + (1 - aA) * lv : aR * env + (1 - aR) * lv;
    const g = Math.pow(10, gainDb(env) / 20) * 0.64;
    L[i] = l * g;
    R[i] = r * g;
  }
}
// Writes a 16-bit stereo WAV file.
function wav(file, L, R) {
  const n = L.length;
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 4, 40);
  // One gain for every file: the loudest moment of either bike stays under
  // full scale.
  const G = 1.6;
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(
        Math.max(-32767, Math.min(32767, Math.round(L[i] * G * 32767))),
        44 + i * 4);
    b.writeInt16LE(
        Math.max(-32767, Math.min(32767, Math.round(R[i] * G * 32767))),
        46 + i * 4);
  }
  fs.writeFileSync(file, b);
}
const cat = (parts) => {
  const n = parts.reduce((a, p) => a + p[0].length, 0);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  let o = 0;
  for (const [l, r] of parts) {
    L.set(l, o);
    R.set(r, o);
    o += l.length;
  }
  return [L, R];
};
const gap = (s) =>
    [new Float32Array(Math.round(s * SR)),
     new Float32Array(Math.round(s * SR))];
// Peak and mean power [dB] of a stereo signal.
const stats = (L, R) => {
  let p = 0;
  let e = 0;
  for (let i = 0; i < L.length; i++) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (a > p) p = a;
    e += 0.5 * (L[i] * L[i] + R[i] * R[i]);
  }
  return {peak: p, rmsDb: 10 * Math.log10(e / L.length + 1e-12)};
};

module.exports = {
  play,
  mix,
  SCENES,
  SR,
};

if (require.main === module) {
  const out = process.argv[2];
  if (!out) {
    console.error('usage: tempesta_samples.js <outDir>');
    process.exit(2);
  }
  fs.mkdirSync(out, {recursive: true});
  const all = [];
  const report = {};
  for (const [name, sc] of Object.entries(SCENES)) {
    const slot = name === '4_vorbeifahrt' ? 1 : 0;
    const parts = [];
    for (const id of ['strada', 'tempesta']) {
      const [L, R] = play(AX.BIKES[id], sc.sec, sc.f, slot);
      mix(L, R);
      const s = stats(L, R);
      report[name + ' ' + id] = {
        peak: +(s.peak * 1.6).toFixed(3),
        rmsDb: +s.rmsDb.toFixed(1),
      };
      parts.push([L, R], gap(0.8));
    }
    const ab = cat(parts);
    wav(path.join(out, name + '.wav'), ab[0], ab[1]);
    all.push(ab);
  }
  const A = cat(all);
  wav(path.join(out, 'alle.wav'), A[0], A[1]);
  console.log(JSON.stringify(report, null, 1));
  try {
    for (const f of fs.readdirSync(out).filter((f) => f.endsWith('.wav'))) {
      cp.execFileSync('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-i',
        path.join(out, f),
        '-b:a',
        '256k',
        path.join(out, f.replace('.wav', '.mp3')),
      ]);
    }
    console.log('mp3 written');
  } catch (e) {
    console.log('(no ffmpeg: wav only)');
  }
}
