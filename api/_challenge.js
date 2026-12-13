/* APEX online, the weekly challenge (WOCHE) on the server - a leading underscore: Vercel does not make this file a route of its own.
   - the week by the server's clock (js/challenge.js, loaded by api/_lib.js): C.now(), C.current()
   - the wins, counted by the database from challenge_runs (supabase/2026-12-13-challenge.sql, apex_challenge_wins): place 1 of each
     finished week from week 0 that had 3 players or more. No cron: a week is finished once the next has begun, so the wins are asked
     for the weeks before the current one and kept 10 minutes (in this instance's memory) - though not in a week's first 2 minutes,
     while late runs of the week before can still land.
   - the SQL not run yet: PostgREST answers 404 for a function it does not know. That is remembered 10 minutes and said once in the
     log, then asked again, so running the SQL is picked up without a deploy. Any other failure: said, not kept, and the last count kept
     for the same weeks answered (past its 10 minutes: stale but right), no wins only without one.
   - a verified ride handed in in WOCHE (POST /api/run with week): C.submit() writes it into the week (apex_challenge_submit) if it is
     the server's week, the week's track, bike and weather, and no copy of a stored run (below). */
'use strict';
const zlib = require('zlib');
const { AX, db } = require('./_lib.js');
const { readTape, MAX_STEPS } = require('./_verify.js');
const KEEP_MS = 600000, SETTLE_MS = 120000;
let kept = null, missingAt = null, warned = false;      // kept: { before, t, v }, the wins of the weeks before `before`, asked at t

/* the copy check: /api/ghost hands out every stored tape, and a tape is bound to no player (api/_verify.js), so a rider could hand in
   another's ride as his own and win a week with it. A week's ride is held against the stored runs of its track (as it is now), bike and
   weather that are at most 1 s faster or slower: other riders', and his own from before this week (the week counts only rides of this
   week) - the nearest of them, 5 at or above its time and 5 below it (a copy rides again to its original's very ms; any 10 of the runs
   within the second around it could leave the original out on a full board). Where its inputs agree with one in 95 % of its steps or more, it is a
   copy: not counted for the week (on the board it stays). Compared is what the server rides (api/_verify.js readTape: every input
   clamped to what keys and pads can give), the six inputs each within 0.01 from each tape's first step, over the steps it rode of the
   ride handed in (verify and verifyLap stop at the line: a copy can put any number of steps after it, with any inputs, without changing
   the ride; nor do those of the stored tape count). The steer of a step on the keys with LENKHILFE (flags: leanAssist, neither analog
   bit - the default on the keys) is compared by its direction only: the physics rides only that (js/input.js leanAssist takes its sign;
   its size is read only in a slide, js/physics.js), so every key press of another's tape scaled to 0.5 rides the same ride. Honest keys
   give +-1 or 0 anyway; a slide's size taken as alike is the safe side. Otherwise not the flags: the wheelie bit is read by no physics,
   and the others say how the inputs were given (a pad, the assists), not what they were - another rider's inputs are copied whatever
   they are given with. Nor the positions (st) or the start (snap). A copy can change all of those, or push an input past its clamp,
   without changing the ride. A bot or a much changed copy is not caught (the spec's known limit). */
const NEAR = 0.01, SAME = 0.95, EACH_SIDE = 5;
const unpack = (d) => (d.startsWith('gz:') ? JSON.parse(zlib.gunzipSync(Buffer.from(d.slice(3), 'base64')).toString('utf8')) : JSON.parse(d));      // (as api/ghost.js: stored compressed, or as plain JSON)
const ridden = (packed) => readTape(packed, MAX_STEPS);      // (every step's inputs as the server rides them; null if it will not do)
// a stored tape as ridden; null if it cannot be read (then it is passed over: one bad tape does not make every ride near it an 'error')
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
// o as C.submit has it (its track, bike and weather the week's: nothing else goes into the request), start the week's (ms)
async function copied(o, start) {
  const q = 'runs?select=id&track=eq.' + o.track + '&track_hash=eq.' + o.hash + '&bike=eq.' + o.bike + '&weather=eq.' + o.weather;
  const who = '&or=(player_id.neq.' + o.pid + ',created_at.lt.' + new Date(start).toISOString() + ')';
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

const C = module.exports = {
  now: () => Date.now(),      // (the server's clock; tools/net/challenge.check.js puts in its own)
  current: () => AX.Challenge.week(C.now()),
  missing: (e) => /database 404/.test(String(e && e.message)),
  // { <player id>: { wins, last } }: how many weeks each winner won and his latest (a week index); {} when it cannot be had
  async wins() {
    const now = C.now(), w = AX.Challenge.week(now), before = w.index;
    if (before <= 0) return {};      // (no week finished yet: week 0 is the first that can be won)
    if (missingAt != null && now - missingAt < KEEP_MS) return {};
    if (kept && kept.before === before && now - kept.t < KEEP_MS) return kept.v;
    let rows;
    try { rows = await db('rpc/apex_challenge_wins', { method: 'POST', body: { p_before: before } }); } catch (e) {
      // (a failure: the last count of the same weeks, stale but right - none would take every winner's emblem off and look to the game
      // like a win taken back; asked again next time)
      if (!C.missing(e)) { console.warn('challenge: no wins (' + e.message + ')'); return kept && kept.before === before ? kept.v : {}; }
      missingAt = now;
      if (!warned) { warned = true; console.warn('apex_challenge_wins missing: run supabase/2026-12-13-challenge.sql to switch on the weekly challenge'); }
      return {};
    }
    const v = {};
    for (const r of rows || []) if (r && r.wins >= 1) v[r.player_id] = { wins: r.wins, last: r.last_week };
    if (now - w.start >= SETTLE_MS) kept = { before, t: now, v };
    return v;
  },
  /* a verified ride handed in in WOCHE: { week (the index it was sent with), pid, track, hash (the track's print), bike, weather, level,
     device, steerAssist, timeMs (as the server rode it), steps (how many of the tape's steps it rode, to the line: verify's), tape
     (packed) }. Into the week's list if it was handed in in the server's week (else 'late': ridden on Sunday, handed in on Monday - it
     counts for no week), on its track, bike and weather (else 'combo') and is no copy (else 'copy'). Answers { index (the server's
     week), counted: true, improved, best (ms), place, of } or { index, counted: false, reason }: 'off' the SQL not run yet (not said:
     every WOCHE ride would say it again), 'error' any other failure (said). Never throws: the run is answered as ever. */
  async submit(o) {
    const w = C.current(), no = (reason) => ({ index: w.index, counted: false, reason });
    try {
      if (o.week !== w.index) return no('late');
      if (!AX.Challenge.matches(w.index, o.track, o.bike, o.weather)) return no('combo');
      if (await copied(o, w.start)) return no('copy');
    } catch (e) { console.warn('challenge: a run not checked for the week (' + e.message + ')'); return no('error'); }
    let k;
    try {
      [k] = await db('rpc/apex_challenge_submit', { method: 'POST', body: { p_week: w.index, p_player: o.pid, p_track: o.track, p_bike: o.bike, p_weather: o.weather,
        p_level: o.level, p_device: o.device, p_steer_assist: o.steerAssist, p_time_ms: o.timeMs } }) || [];
      if (!k) throw new Error('no answer');
    } catch (e) {
      if (C.missing(e)) return no('off');
      console.warn('challenge: a run not written into the week (' + e.message + ')'); return no('error');
    }
    return { index: w.index, counted: true, improved: k.o_improved, best: k.o_best_ms, place: k.o_rank, of: k.o_total };
  },
  reset() { kept = null; missingAt = null; warned = false; }      // (for the checks)
};
