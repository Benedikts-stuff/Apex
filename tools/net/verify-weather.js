/**
 * @fileoverview APEX online: the weather through the server's verification
 * (api/_verify.js). Runs in Node, no browser, no database.
 *
 *     node tools/net/verify-weather.js        exits with 1 if any test fails
 *
 * The tapes that finish are recorded here: the AI rides a run (wet or dry)
 * and its inputs are written down the way the game does it (replay.js:
 * quantised inputs, a position every 4th step), then packed. The dry tape
 * from before the weather existed is fixtures/dry-pass.json.
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const {AX, track} = require('../../api/_lib.js');
const {verify, verifyLap, readTape, gridBike, H} =
    require('../../api/_verify.js');
// The server does not need the AI; the recording here does.
require('../../js/ai.js');
Math.random = AX.RNG(12345);

// The AI rides the pass (to the top) or a circuit (to the end of the first
// lap) in the given weather. Returns the track, the packed tape and the time
// it took [s].
function record(trackId, weather, pace, seed) {
  const tr = track(trackId);
  const t = tr.t;
  const spec = AX.BIKES.corsa;
  const level = 'pro';
  const b = new AX.Bike(
      spec, t, {assist: AX.makeAssist(level), isPlayer: true, weather});
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, pace, seed);
  ai.react = 0;
  const e0 = Object.assign({}, b.assist.elec);
  const snap = AX.snapBike(b);
  const inp = [];
  const fl = [];
  const st = [];
  const q = {};
  let time = null;
  if (!t.open) {
    b.onLap = (_, lap, lapTime) => {
      if (lap === 1 && lapTime > 0) time = lapTime;
    };
  }
  for (let i = 0; i < 120 * 400 && time == null; i++) {
    AX.quantInput(ai.update(H, [b], i * H), q);
    b.step(H, q);
    inp.push(q.steer, q.throttle, q.brake, q.rearBrake, q.bodyX, q.bodyY);
    fl.push(AX.packFlags(q));
    if (i % 4 === 0) {
      for (const k of AX.TAPE_ST) {
        st.push(b[k] || 0);
      }
    }
    if (t.open && b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      time = b.time - (b.speed > 1 ? over / b.speed : 0);
    }
    assert(!b.crashed, 'the AI fell at step ' + i);
  }
  assert(time != null, 'the AI did not finish');
  const packed = AX.packTape(
      {n: fl.length, snap, inp, fl, st, ev: [], level, elec0: e0, weather});
  return {tr, packed, time};
}
const copy = (o) => JSON.parse(JSON.stringify(o));

const wetPass = record('pass', 'wet', 0.9, 5);
const T = {
  'pre-change dry tape rides the same through the strict replayer, and verify answers as before':
      () => {
        const F = JSON.parse(fs.readFileSync(
            path.join(__dirname, 'fixtures/dry-pass.json'), 'utf8'));
        const tr = track('pass');
        assert.strictEqual(F.packed.weather, undefined);
        const tape = readTape(F.packed, 120 * 600);
        const {b, snap} = gridBike(
            tr.t, AX.BIKES.corsa, F.packed.level, F.packed.elec0, F.packed,
            false);
        tape.snap = snap;
        tape.level = F.packed.level;
        tape.elec0 = F.packed.elec0;
        const R = new AX.Replayer(tape, b, {strict: true});
        while (R.step()) {
          ;
        }
        assert.strictEqual(b.weather, 'dry');
        assert.strictEqual(R.snaps, F.snaps);
        assert(Math.abs(R.time - F.time) < 1e-9, 'time ' + R.time);
        assert.strictEqual(b.x, F.end.x);
        assert.strictEqual(b.z, F.end.z);
        assert.strictEqual(b.speed, F.end.speed);
        // As before the weather: the 40 s ride does not reach the top.
        const v = verify(tr, 'corsa', F.packed, null);
        assert.strictEqual(v.ok, false);
        assert.strictEqual(v.reason, 'no finish');
      },
  'wet tape verifies wet': () => {
    assert.strictEqual(wetPass.packed.weather, 'wet');
    const v = verify(wetPass.tr, 'corsa', wetPass.packed, wetPass.time);
    assert(v.ok, 'reason ' + v.reason);
    assert(
        Math.abs(v.time - wetPass.time) < 1e-6 && v.snaps === 0,
        'time ' + v.time + ' vs ' + wetPass.time + ', snaps ' + v.snaps);
  },
  'wet tape submitted as dry fails': () => {
    const p = copy(wetPass.packed);
    delete p.weather;
    const v = verify(wetPass.tr, 'corsa', p, wetPass.time);
    assert.strictEqual(v.ok, false);
    assert(
        ['drift', 'time', 'no finish'].includes(v.reason),
        'reason ' + v.reason);
  },
  'unknown weather fails': () => {
    for (const w of ['snow', '', 7, null, 'constructor', '__proto__']) {
      const p = copy(wetPass.packed);
      p.weather = w;
      const v = verify(wetPass.tr, 'corsa', p, null);
      assert.strictEqual(v.reason, 'weather', JSON.stringify(w));
      assert.strictEqual(
          verifyLap(track('waldring'), 'corsa', p, null, 1, null).reason,
          'weather', 'lap ' + JSON.stringify(w));
    }
  },
  'an explicit dry tape is fine': () => {
    const p = copy(wetPass.packed);
    p.weather = 'dry';
    assert.notStrictEqual(
        verify(wetPass.tr, 'corsa', p, null).reason, 'weather');
  },
  'lap chain keeps the weather': () => {
    const w = record('waldring', 'wet', 0.8, 7);
    const tr = w.tr;
    const a = verifyLap(tr, 'corsa', w.packed, w.time, 1, null);
    assert(a.ok, 'first piece ' + a.reason);
    assert.strictEqual(a.next.weather, 'wet');
    const dry = copy(w.packed);
    delete dry.weather;
    // A second piece claiming dry is refused; a wet one is not refused for
    // its weather.
    assert.strictEqual(
        verifyLap(tr, 'corsa', dry, null, 2, a.next).reason, 'weather');
    assert.notStrictEqual(
        verifyLap(tr, 'corsa', w.packed, null, 2, a.next).reason, 'weather');
    const d = record('waldring', 'dry', 0.8, 7);
    const da = verifyLap(tr, 'corsa', d.packed, d.time, 1, null);
    assert(da.ok, 'dry first piece ' + da.reason);
    assert.strictEqual(da.next.weather, 'dry');
    // And a wet piece after a dry one is refused.
    assert.strictEqual(
        verifyLap(tr, 'corsa', w.packed, null, 2, da.next).reason, 'weather');
  },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + ': ' + e.message);
  }
}
process.exit(bad ? 1 : 0);
