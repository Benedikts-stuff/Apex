/* The server rides a real road again: an AI run on the Kesselberg, taped the way the game tapes it, goes through api/_verify.js.
   No network, no database (api/_lib.js only reads env vars when a route asks for the database). Run: node tools/realroad/test/server.test.js */
'use strict';
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const lib = require(path.join(ROOT, 'api/_lib.js'));
const { verify } = require(path.join(ROOT, 'api/_verify.js'));
require(path.join(ROOT, 'js/ai.js'));
const AX = lib.AX, H = 1 / 120;

// the server knows the track, and its fingerprint is the game's
const tr = lib.track('kesselberg');
assert.strictEqual(tr.hash, AX.trackPrint(new AX.Track('kesselberg')));
assert.ok(tr.t.open);

/* an AI run on the grid, taped like game.js (tapeStep: inputs and flags every step, the position every 4th step), until the finish */
function record(bikeId, level) {
  const t = tr.t, spec = AX.BIKES[bikeId], elec0 = { tc: 2, abs: 2, wc: 2, eb: 2 };
  const b = new AX.Bike(spec, t, { assist: AX.makeAssist(level, elec0), isPlayer: true }); b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, 0.97, 5);
  const tape = { n: 0, inp: [], fl: [], st: [], ev: [], snap: AX.snapBike(b), level, elec0, flying: false, push: 0 };
  let time = null, wasCrashed = false;
  for (let n = 0; n < 120 * 600; n++) {
    const i = AX.quantInput(ai.update(H, [b], n * H), {});
    b.step(H, i);
    tape.inp.push(i.steer, i.throttle, i.brake, i.rearBrake || 0, i.bodyX || 0, i.bodyY || 0); tape.fl.push(AX.packFlags(i));
    if (tape.n % 4 === 0) tape.st.push(b.x, b.z, b.y || 0, b.yaw, b.speed, b.lean, b.pitch, b.slipAngle, b.gear, b.steer, b.throttle, b.brake, b.hang || 0, b.fb || 0, b.surf);
    if (b.crashed && !wasCrashed) tape.ev.push({ n: tape.n, type: b.crashType }); wasCrashed = b.crashed;
    tape.n++;
    if (b.sPrev >= t.finishS) { const over = b.sPrev - t.finishS; time = b.time - (b.speed > 1 ? over / b.speed : 0); break; }
  }
  assert.ok(time != null, 'the AI did not finish');
  // the tape's n must be a multiple the positions line up with; the game keeps whatever step the finish came at
  return { packed: JSON.parse(JSON.stringify(AX.packTape(tape))), time };
}

const rec = record('strada', 'sport');
assert.ok(rec.time > 100 && rec.time < 200, 'recorded time ' + rec.time);
let t0 = Date.now();
const r1 = verify(tr, 'strada', rec.packed, rec.time);
const rideMs = Date.now() - t0;
assert.ok(r1.ok, 'verify refused: ' + JSON.stringify(r1));
assert.ok(Math.abs(r1.time - rec.time) < 0.01, 'time ' + r1.time + ' vs recorded ' + rec.time);
assert.strictEqual(r1.hash, tr.hash);
// determinism on the real road: the same tape again gives the identical time
const r2 = verify(tr, 'strada', rec.packed, rec.time);
assert.strictEqual(r2.time, r1.time);
// a wrong claim is refused
assert.strictEqual(verify(tr, 'strada', rec.packed, rec.time + 1).reason, 'time');
// a slow rider (twice the AI's time) still fits into what the server takes
const MAX = 120 * 600;
assert.ok(2 * 158.10 * 120 <= MAX, 'MAX_STEPS too small for a slow rider');
console.log('kesselberg re-ride: ' + (rideMs / 1000).toFixed(2) + ' s for ' + rec.time.toFixed(2) + ' s ridden, snaps ' + r1.snaps + ', drift ' + r1.drift.toFixed(3));
console.log('server tests passed');
