/* APEX online, the copy check - a leading underscore: Vercel does not make this file a route of its own. Used by POST /api/run (api/run.js:
   a pass run, a circuit lap marked as a best, before it is written: against other riders' stored runs) and by the weekly challenge
   (api/_challenge.js: against other riders' and the rider's own from before the week).

   /api/ghost hands out every stored tape, and a tape is bound to no player (api/_verify.js), so a rider could hand in another's ride as
   his own - for the board, the ranks, the record crown and the week. A ride is held against the stored runs of its track (as it is now),
   bike and weather that are at most 1 s faster or slower - the nearest of them, 5 at or above its time and 5 below it (a copy rides again
   to its original's very ms; any 10 of the runs within the second around it could leave the original out on a full board). Where its
   inputs agree with one in 95 % of its steps or more, it is a copy. Compared is what the server rides (api/_verify.js readTape: every
   input clamped to what keys and pads can give), the six inputs each within 0.01 from each tape's first step, over the steps it rode of
   the ride handed in (verify and verifyLap stop at the line: a copy can put any number of steps after it, with any inputs, without
   changing the ride; nor do those of the stored tape count). The steer of a step on the keys with LENKHILFE (flags: leanAssist, neither
   analog bit - the default on the keys) is compared by its direction only: the physics rides only that (js/input.js leanAssist takes its
   sign; its size is read only in a slide, js/physics.js), so every key press of another's tape scaled to 0.5 rides the same ride. Honest
   keys give +-1 or 0 anyway; a slide's size taken as alike is the safe side. Otherwise not the flags: the wheelie bit is read by no
   physics, and the others say how the inputs were given (a pad, the assists), not what they were - another rider's inputs are copied
   whatever they are given with. Nor the positions (st) or the start (snap). A copy can change all of those, or push an input past its
   clamp, without changing the ride. A stored tape that cannot be read is passed over (one bad tape does not stop every ride near it).
   A bot or a much changed copy is not caught (the spec's known limit).
   Its cost: two small requests for the ids, one for at most 10 tapes, then a loop over the steps - well under a second, also for a lap
   of a chain. */
'use strict';
const zlib = require('zlib');
const { db } = require('./_lib.js');
const { readTape, MAX_STEPS } = require('./_verify.js');

const NEAR = 0.01, SAME = 0.95, EACH_SIDE = 5;
const unpack = (d) => (d.startsWith('gz:') ? JSON.parse(zlib.gunzipSync(Buffer.from(d.slice(3), 'base64')).toString('utf8')) : JSON.parse(d));      // (as api/ghost.js: stored compressed, or as plain JSON)
const ridden = (packed) => readTape(packed, MAX_STEPS);      // (every step's inputs as the server rides them; null if it will not do)
// a stored tape as ridden; null if it cannot be read (then it is passed over)
const storedTape = (d) => { try { return ridden(unpack(d)); } catch (e) { return null; } };
// step i's steer as the physics rides it: on the keys with LENKHILFE (flags 4 of the low three) only its direction, else as it is
const steerOf = (t, i) => (((t.fl[i] | 0) & 7) === 4 ? Math.sign(t.inp[6 * i]) : t.inp[6 * i]);
// the share of the first `steps` of a's steps (those the server rode) that b has the same six inputs in
function agree(a, b, steps) {
  let k = 0;
  for (let i = 0, m = Math.min(steps, b.n); i < m; i++) {
    let same = Math.abs(steerOf(a, i) - steerOf(b, i)) <= NEAR;
    for (let j = 6 * i + 1; same && j < 6 * i + 6; j++) same = Math.abs(a.inp[j] - b.inp[j]) <= NEAR;
    if (same) k++;
  }
  return k / steps;
}
/* whether a verified ride is a copy of a stored one. o: { pid (the rider), track, hash (the track's print), bike, weather, timeMs (as the
   server rode it), steps (how many of the tape's steps it rode, to the line), tape (packed) }. ownBefore (ms): the rider's own runs stored
   before then count as well (the week: a ride from before it is no ride of the week); without it only other riders' runs (the board:
   beating your own old tape with itself changes nothing, apex_submit keeps the faster). Throws when the database fails. */
async function copied(o, ownBefore) {
  const q = 'runs?select=id&track=eq.' + o.track + '&track_hash=eq.' + o.hash + '&bike=eq.' + o.bike + '&weather=eq.' + o.weather;
  const who = ownBefore == null ? '&player_id=neq.' + o.pid : '&or=(player_id.neq.' + o.pid + ',created_at.lt.' + new Date(ownBefore).toISOString() + ')';
  const [up, down] = await Promise.all([      // (the nearest first: the runs_board index walks time_ms out from the ride's own)
    db(q + '&time_ms=gte.' + o.timeMs + '&time_ms=lte.' + (o.timeMs + 1000) + who + '&order=time_ms.asc&limit=' + EACH_SIDE),
    db(q + '&time_ms=gte.' + (o.timeMs - 1000) + '&time_ms=lt.' + o.timeMs + who + '&order=time_ms.desc&limit=' + EACH_SIDE)]);
  const ids = (up || []).concat(down || []).map((r) => r && r.id).filter(Number.isSafeInteger);
  if (!ids.length) return false;
  const mine = ridden(o.tape), steps = o.steps;      // (neither can fail: verify() rode it, and steps is how far)
  if (!mine || !Number.isInteger(steps) || steps < 1 || steps > mine.n) throw new Error('the tape or its ridden steps cannot be read');
  const tapes = await db('tapes?select=run_id,data&run_id=in.(' + ids.join(',') + ')') || [];
  return tapes.some((t) => { const b = storedTape(t && t.data); return !!b && agree(mine, b, steps) >= SAME; });
}

module.exports = { copied, agree, steerOf, storedTape, NEAR, SAME, EACH_SIDE };
