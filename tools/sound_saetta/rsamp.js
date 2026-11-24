// render the game's sample voice offline: node rsamp.js ROOT curve.json out.wav [tuneJSON]
const fs = require('fs'), path = require('path'); const ROOT = process.argv[2];
global.window = global; global.document = { currentScript: null };
require(path.join(ROOT, 'js/core.js')); require(path.join(ROOT, 'js/audio.js')); require(path.join(ROOT, 'assets/snd_saetta.js'));
const P = APEX_SND.saetta, b64 = (s) => Buffer.from(s, 'base64');
const rpmB = b64(P.rpm), rpm = new Float32Array(rpmB.length / 2); for (let i = 0; i < rpm.length; i++) rpm[i] = rpmB.readUInt16LE(i * 2);
const fl = new Uint8Array(b64(P.fl)); const wav = fs.readFileSync('corpus.wav'), n = (wav.length - 44) / 2, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = wav.readInt16LE(44 + i * 2) / 32768;
const sr = 44100, spec = AX.BIKES.saetta, e = spec.engine.sample, tune = Object.assign({}, e.tune, process.argv[5] ? JSON.parse(process.argv[5]) : {});
const Synth = AX.makeEngineSynthClass(); const s = new Synth(sr, 1);
s.message({ t: 'corpus', name: e.name, x, rpm, fl, fps: P.fps });
const segs = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).segs;
s.message({ t: 'cfg', i: 0, kind: 'sample', sample: e.name, redline: spec.redline, idle: spec.idle, tune });
const PR = {}; { const v = s.v[0]; for (const nm of ['far', 'near', 'tone', 'control', 'align', 'lowpass', 'chunk']) { const f = v[nm].bind(v); PR[nm] = [0, 0, 0]; v[nm] = (...a) => { const t = process.hrtime.bigint(); const r = f(...a); const d = Number(process.hrtime.bigint() - t) / 1e6; const q = PR[nm]; q[0]++; q[1] += d; q[2] = Math.max(q[2], d); return r; }; } }
let total = 0; for (const g of segs) total += Math.round(g[3] * sr);
const out = new Float32Array(total), L = new Float32Array(128), R = new Float32Array(128); let o = 0;
s.message({ t: 'set', v: [[segs[0][0], segs[0][2], 1, 0, 0, 0, 0]] }); s.v[0].vol = 1; s.v[0].rpm = segs[0][0];
const t0 = Date.now(); let worst = 0;
for (const [r0, r1, thr, sec] of segs) {
  const nn = Math.round(sec * sr);
  for (let i = 0; i < nn; i += 128) {
    const k = Math.min(128, nn - i), r = r0 + (r1 - r0) * (i / nn);
    s.message({ t: 'set', v: [[r, thr, 1, 0, 0, 0, 0]] }); const a = process.hrtime.bigint(); s.render(L, R, k); const d = Number(process.hrtime.bigint() - a) / 1e6; if (d > worst) worst = d; out.set(L.subarray(0, k), o); o += k;
  }
}
let pk = 0, ss = 0; for (const v of out) { pk = Math.max(pk, Math.abs(v)); ss += v * v; }
const g = pk > 0 ? 0.89 / pk : 1, buf = Buffer.alloc(44 + total * 2); buf.write('RIFF', 0); buf.writeUInt32LE(36 + total * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(total * 2, 40);
for (let i = 0; i < total; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * g * 32767))), 44 + i * 2);
fs.writeFileSync(process.argv[4], buf);
console.log(JSON.stringify(PR)); console.log('wrote', process.argv[4], 'rms', Math.sqrt(ss / total).toFixed(4), 'peak', pk.toFixed(3), 'render', ((Date.now() - t0) / (total / sr) * 100).toFixed(1) + '% of real time, worst 128-sample block', worst.toFixed(2), 'ms (budget 2.9)');
