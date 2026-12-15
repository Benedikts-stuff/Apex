/**
 * @fileoverview Checks that the server rides a real road again: an AI run on
 * each real road, taped the way the game tapes it, goes through
 * api/_verify.js.
 *
 * No network, no database (api/_lib.js only reads env vars when a route asks
 * for the database).
 *
 *     node tools/realroad/test/server.test.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const lib = require(path.join(ROOT, 'api/_lib.js'));
const {verify} = require(path.join(ROOT, 'api/_verify.js'));
require(path.join(ROOT, 'js/ai.js'));
const AX = lib.AX;
const H = 1 / 120;

// TIME: the range an AI run takes [s].
const IDS = ['kesselberg', 'oberjoch'];
const TIME = {
  kesselberg: [100, 200],
  oberjoch: [150, 400],
};

// An AI run from the grid, taped like game.js (tapeStep: inputs and flags
// every step, the position every 4th step), until the finish.
function record(tr, bikeId, level) {
  const t = tr.t;
  const spec = AX.BIKES[bikeId];
  const elec0 = {tc: 2, abs: 2, wc: 2, eb: 2};
  const b = new AX.Bike(
      spec, t, {assist: AX.makeAssist(level, elec0), isPlayer: true});
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, 0.97, 5);
  const tape = {
    n: 0,
    inp: [],
    fl: [],
    st: [],
    ev: [],
    snap: AX.snapBike(b),
    level,
    elec0,
    flying: false,
    push: 0,
  };
  let time = null;
  let wasCrashed = false;
  for (let n = 0; n < 120 * 600; n++) {
    const i = AX.quantInput(ai.update(H, [b], n * H), {});
    b.step(H, i);
    tape.inp.push(
        i.steer, i.throttle, i.brake, i.rearBrake || 0, i.bodyX || 0,
        i.bodyY || 0);
    tape.fl.push(AX.packFlags(i));
    if (tape.n % 4 === 0) {
      tape.st.push(
          b.x, b.z, b.y || 0, b.yaw, b.speed, b.lean, b.pitch, b.slipAngle,
          b.gear, b.steer, b.throttle, b.brake, b.hang || 0, b.fb || 0, b.surf);
    }
    if (b.crashed && !wasCrashed) tape.ev.push({n: tape.n, type: b.crashType});
    wasCrashed = b.crashed;
    tape.n++;
    if (b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      time = b.time - (b.speed > 1 ? over / b.speed : 0);
      break;
    }
  }
  assert.ok(time != null, 'the AI did not finish');
  // The tape's n must be a multiple the positions line up with; the game
  // keeps whatever step the finish came at.
  return {packed: JSON.parse(JSON.stringify(AX.packTape(tape))), time};
}

const rides = {};
for (const id of IDS) {
  // The server knows the track, and its fingerprint is the game's.
  const tr = lib.track(id);
  assert.strictEqual(tr.hash, AX.trackPrint(new AX.Track(id)));
  assert.ok(tr.t.open);
  const rec = record(tr, 'strada', 'sport');
  assert.ok(
      rec.time > TIME[id][0] && rec.time < TIME[id][1],
      id + ' recorded time ' + rec.time);
  const t0 = Date.now();
  const r1 = verify(tr, 'strada', rec.packed, rec.time);
  const rideMs = Date.now() - t0;
  assert.ok(r1.ok, id + ' verify refused: ' + JSON.stringify(r1));
  assert.ok(
      Math.abs(r1.time - rec.time) < 0.01,
      'time ' + r1.time + ' vs recorded ' + rec.time);
  assert.strictEqual(r1.hash, tr.hash);
  // Determinism on the real road: the same tape again gives the identical
  // time.
  const r2 = verify(tr, 'strada', rec.packed, rec.time);
  assert.strictEqual(r2.time, r1.time);
  // A wrong claim is refused.
  assert.strictEqual(
      verify(tr, 'strada', rec.packed, rec.time + 1).reason, 'time');
  rides[id] = {tr, rec};
  console.log(
      id + ' re-ride: ' + (rideMs / 1000).toFixed(2) + ' s for ' +
      rec.time.toFixed(2) + ' s ridden, snaps ' + r1.snaps + ', drift ' +
      r1.drift.toFixed(3));
}
const {tr, rec} = rides.kesselberg;
// A slow rider (twice the slowest AI bike, 158.10 s) still fits into what
// the server takes.
const {MAX_STEPS} = require(path.join(ROOT, 'api/_verify.js'));
assert.ok(
    MAX_STEPS >= 72000 && 2 * 158.10 * 120 <= MAX_STEPS,
    'MAX_STEPS ' + MAX_STEPS);

// The manifest lists exactly the road files present, sorted, and they all
// loaded.
const fs = require('fs');
const present = fs.readdirSync(path.join(ROOT, 'tracks'))
                    .filter((f) => /\.road\.js$/.test(f))
                    .sort();
assert.deepStrictEqual(lib.ROADS.FILES, present);
assert.deepStrictEqual(lib.ROADS.loaded, present);

// vercel.json: every route has its own entry (no overlapping globs) and
// ships the road files; the run route keeps its long timeout.
{
  const fns =
      JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'))
          .functions;
  const routes = fs.readdirSync(path.join(ROOT, 'api'))
                     .filter((f) => /\.js$/.test(f) && f[0] !== '_')
                     .map((f) => 'api/' + f)
                     .sort();
  assert.deepStrictEqual(Object.keys(fns).sort(), routes);
  for (const r of routes) {
    assert.strictEqual(fns[r].includeFiles, 'tracks/*.road.js', r);
  }
  assert.strictEqual(fns['api/run.js'].maxDuration, 60);
}

// A road file that throws is logged and skipped; the rest keeps working.
{
  const logged = [];
  const old = console.error;
  console.error = (m) => logged.push(m);
  const n = lib.ROADS.loaded.length;
  lib.ROADS.add('broken.road.js', () => {
    AX.TRACKS.broken = {};
    throw new Error('bad bake');
  });
  assert.ok(!AX.TRACKS.broken, 'half-registered track left behind');
  console.error = old;
  assert.strictEqual(lib.ROADS.loaded.length, n);
  assert.ok(
      /broken\.road\.js.*bad bake/.test(logged[0]), 'not logged: ' + logged);
  assert.ok(verify(tr, 'strada', rec.packed, rec.time).ok);
  assert.throws(() => lib.track('broken'), (e) => e.status === 400);
}
console.log('server tests passed');
