/**
 * @fileoverview APEX online, the copy check: is a verified ride a copy of
 * another stored tape?
 *
 * The leading underscore keeps Vercel from making this file a route. Used by
 * POST /api/run (api/run.js: a pass run, or a circuit lap marked as a best,
 * before it is written; against other riders' stored runs) and by the weekly
 * challenge (api/_challenge.js: against other riders' runs and the rider's own
 * from before the week).
 *
 * Why: /api/ghost hands out every stored tape, and a tape is bound to no
 * player (api/_verify.js), so a rider could hand in another's ride as his own,
 * for the board, the ranks, the record crown and the week.
 *
 * Which runs: those of the same track (as it is now), bike and weather that
 * are at most 1 s faster or slower; the nearest of them, 5 at or above the
 * ride's time and 5 below it. A copy rides again to its original's very ms;
 * any 10 runs within the second around it could leave the original out on a
 * full board.
 *
 * Copy: where the inputs agree with one stored tape in 95 % of the steps or
 * more. Compared is what the server rides (api/_verify.js readTape: every
 * input clamped to what keys and pads can give), the six inputs each within
 * 0.01, from each tape's first step, over the steps the handed-in ride rode.
 * verify and verifyLap stop at the line, so a copy can put any number of steps
 * after it, with any inputs, without changing the ride; nor do the stored
 * tape's steps beyond those count.
 *
 * The steer of a step on the keys with LENKHILFE (flags: leanAssist, neither
 * analog bit; the default on the keys) is compared by its direction only: the
 * physics rides only that (js/input.js leanAssist takes its sign; its size is
 * read only in a slide, js/physics.js), so every key press of another's tape
 * scaled to 0.5 rides the same ride. Honest keys give +-1 or 0 anyway; taking
 * a slide's size as alike is the safe side.
 *
 * Not compared: the other flags (the wheelie bit is read by no physics; the
 * rest say how the inputs were given, a pad or the assists, not what they
 * were, and another rider's inputs are copied whatever they are given with),
 * the positions (st) and the start (snap). A copy can change all of those, or
 * push an input past its clamp, without changing the ride.
 *
 * A stored tape that cannot be read is passed over (one bad tape does not stop
 * every ride near it). A bot or a much changed copy is not caught (the spec's
 * known limit).
 *
 * Cost: two small requests for the ids, one for at most 10 tapes, then a loop
 * over the steps; well under a second, also for a lap of a chain.
 */
'use strict';
const zlib = require('zlib');
const {db} = require('./_lib.js');
const {readTape, MAX_STEPS} = require('./_verify.js');

const NEAR = 0.01;
const SAME = 0.95;
const EACH_SIDE = 5;
// As api/ghost.js: stored compressed, or as plain JSON.
const unpack = (d) =>
    (d.startsWith('gz:') ?
         JSON.parse(zlib.gunzipSync(Buffer.from(d.slice(3), 'base64'))
                        .toString('utf8')) :
         JSON.parse(d));
// Every step's inputs as the server rides them; null if it will not do.
const ridden = (packed) => readTape(packed, MAX_STEPS);
/**
 * A stored tape as ridden.
 * @param {string} d The stored data ('gz:' + base64, or plain JSON).
 * @return {?Object} The unpacked tape, or null if it cannot be read (then it
 *     is passed over).
 */
const storedTape = (d) => {
  try {
    return ridden(unpack(d));
  } catch (e) {
    return null;
  }
};
/**
 * Step i's steer as the physics rides it: on the keys with LENKHILFE (flags 4
 * of the low three) only its direction, else as it is.
 * @param {!Object} t An unpacked tape (readTape).
 * @param {number} i The step.
 * @return {number} The steer, -1..1.
 */
const steerOf = (t, i) =>
    (((t.fl[i] | 0) & 7) === 4 ? Math.sign(t.inp[6 * i]) : t.inp[6 * i]);
/**
 * The share of a's first `steps` steps (those the server rode) in which b has
 * the same six inputs (each within NEAR).
 * @param {!Object} a The handed-in tape, unpacked.
 * @param {!Object} b A stored tape, unpacked.
 * @param {number} steps How many of a's steps the server rode.
 * @return {number} The share, 0..1.
 */
function agree(a, b, steps) {
  let k = 0;
  for (let i = 0, m = Math.min(steps, b.n); i < m; i++) {
    let same = Math.abs(steerOf(a, i) - steerOf(b, i)) <= NEAR;
    for (let j = 6 * i + 1; same && j < 6 * i + 6; j++) {
      same = Math.abs(a.inp[j] - b.inp[j]) <= NEAR;
    }
    if (same) k++;
  }
  return k / steps;
}
/**
 * Whether a verified ride is a copy of a stored one.
 *
 * Without ownBefore only other riders' runs count (the board: beating your own
 * old tape with itself changes nothing, apex_submit keeps the faster).
 * @param {{pid: string, track: string, hash: string, bike: string,
 *     weather: string, timeMs: number, steps: number, tape: !Object}} o The
 *     ride: pid the rider, hash the track's print, timeMs as the server rode
 *     it, steps how many of the tape's steps it rode (to the line), tape the
 *     packed tape.
 * @param {?number=} ownBefore A time [ms]: the rider's own runs stored before
 *     it count as well (the week: a ride from before it is no ride of the
 *     week).
 * @return {!Promise<boolean>} True if it is a copy. Throws when the database
 *     fails.
 */
async function copied(o, ownBefore) {
  const q = 'runs?select=id&track=eq.' + o.track + '&track_hash=eq.' + o.hash +
      '&bike=eq.' + o.bike + '&weather=eq.' + o.weather;
  const who = ownBefore == null ? '&player_id=neq.' + o.pid :
                                  '&or=(player_id.neq.' + o.pid +
          ',created_at.lt.' + new Date(ownBefore).toISOString() + ')';
  // The nearest first: the runs_board index walks time_ms out from the ride's
  // own.
  const [up, down] = await Promise.all([
    db(q + '&time_ms=gte.' + o.timeMs + '&time_ms=lte.' + (o.timeMs + 1000) +
       who + '&order=time_ms.asc&limit=' + EACH_SIDE),
    db(q + '&time_ms=gte.' + (o.timeMs - 1000) + '&time_ms=lt.' + o.timeMs +
       who + '&order=time_ms.desc&limit=' + EACH_SIDE),
  ]);
  const ids = (up || [])
                  .concat(down || [])
                  .map((r) => r && r.id)
                  .filter(Number.isSafeInteger);
  if (!ids.length) return false;
  // Neither can fail: verify() rode it, and steps is how far.
  const mine = ridden(o.tape);
  const steps = o.steps;
  if (!mine || !Number.isInteger(steps) || steps < 1 || steps > mine.n) {
    throw new Error('the tape or its ridden steps cannot be read');
  }
  const tapes =
      await db('tapes?select=run_id,data&run_id=in.(' + ids.join(',') + ')') ||
      [];
  return tapes.some((t) => {
    const b = storedTape(t && t.data);
    return !!b && agree(mine, b, steps) >= SAME;
  });
}

module.exports = {
  copied,
  agree,
  steerOf,
  storedTape,
  NEAR,
  SAME,
  EACH_SIDE,
};
