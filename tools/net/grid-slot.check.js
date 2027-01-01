/**
 * @fileoverview The times of races with friends (api/_verify.js): they start
 * from a standstill on any of the lobby's four grid places (tape.slot). Runs
 * in Node, no browser, no database.
 *
 *     node tools/net/grid-slot.check.js        exits with 1 if any test fails
 *
 * An AI rides the pass and two laps of the Waldring from each place, its
 * inputs written down as the game does; the server rides them again.
 */
'use strict';
const assert = require('node:assert');
const {AX, track} = require('../../api/_lib.js');
const {verify, verifyLap, H} = require('../../api/_verify.js');
// The server does not need the AI; the recording here does.
require('../../js/ai.js');
Math.random = AX.RNG(12345);

/**
 * Rides a race from a grid place.
 * @param {string} trackId The track.
 * @param {number} slot The grid place, from 0.
 * @return {!Object} tr, the live tape, and laps: [{time, k}] (k: the step
 *     with the line); on the pass one.
 */
function record(trackId, slot) {
  const tr = track(trackId);
  const t = tr.t;
  const level = 'pro';
  const b = new AX.Bike(
      AX.BIKES.corsa, t, {assist: AX.makeAssist(level), isPlayer: true});
  b.placeOnGrid(slot);
  const ai = new AX.AIRider(b, t, 0.85, 5);
  ai.react = 0;
  const tape = {
    n: 0,
    snap: AX.snapBike(b),
    inp: [],
    fl: [],
    st: [],
    ev: [],
    level,
    elec0: Object.assign({}, b.assist.elec),
    weather: 'dry',
  };
  const laps = [];
  b.onLap = (_, lap, time) => {
    if (!t.open && lap > 0) laps.push({time, k: tape.n});
  };
  const q = {};
  for (let i = 0; i < 120 * 400 && laps.length < (t.open ? 1 : 2); i++) {
    AX.quantInput(ai.update(H, [b], i * H), q);
    b.step(H, q);
    tape.inp.push(q.steer, q.throttle, q.brake, q.rearBrake, q.bodyX, q.bodyY);
    tape.fl.push(AX.packFlags(q));
    if (i % 4 === 0) {
      for (const k of AX.TAPE_ST) {
        tape.st.push(b[k] || 0);
      }
    }
    if (t.open && b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      laps.push({
        time: b.time - (b.speed > 1 ? over / b.speed : 0),
        k: tape.n,
      });
    }
    tape.n++;
    assert(!b.crashed, 'the AI fell at step ' + i);
  }
  return {tr, tape, laps};
}
const near = (v, time, msg) => assert(
    v.ok && Math.abs(v.time - time) < 1e-6 && v.snaps === 0,
    msg + ': ' + JSON.stringify([v.ok, v.reason, v.time, time, v.snaps]));
const withSlot = (p, slot) => Object.assign({}, p, {slot});

const T = {};
for (const slot of [0, 1, 2, 3]) {
  T['the pass from place ' + (slot + 1)] = () => {
    const {tr, tape, laps} = record('pass', slot);
    const p = AX.packTape(tape);
    near(verify(tr, 'corsa', withSlot(p, slot), laps[0].time), laps[0].time,
         'the run');
    if (slot) {
      assert(!verify(tr, 'corsa', p, laps[0].time).ok,
             'without its place it must not pass');
    }
  };
  T['two laps from place ' + (slot + 1)] = () => {
    const {tr, tape, laps} = record('waldring', slot);
    const a = AX.packTapeRange(tape, 0, laps[0].k + 1);
    const v = verifyLap(
        tr, 'corsa', withSlot(a, slot), laps[0].time, 1, null);
    near(v, laps[0].time, 'lap 1');
    // Its clock runs from the lights: as a ghost it starts from the grid.
    assert.strictEqual(v.ghost.lead, 0);
    const b = AX.packTapeRange(tape, v.next.at, laps[1].k + 1);
    near(verifyLap(tr, 'corsa', withSlot(b, slot), laps[1].time, 2, v.next),
         laps[1].time, 'lap 2');
  };
}
T['a place that is none is refused'] = () => {
  const {tr, tape, laps} = record('pass', 0);
  const p = AX.packTape(tape);
  for (const s of [-1, 4, 1.5, '1', NaN, {}]) {
    assert.strictEqual(
        verify(tr, 'corsa', withSlot(p, s), laps[0].time).reason, 'tape',
        String(s));
  }
  for (const s of [undefined, null]) {
    near(verify(tr, 'corsa', withSlot(p, s), laps[0].time), laps[0].time,
         'none said: the first');
  }
};

let bad = 0;
for (const [name, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + name);
  } catch (e) {
    bad++;
    console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]);
  }
}
console.log(bad ? bad + ' failed' : 'all ok');
process.exit(bad ? 1 : 0);
