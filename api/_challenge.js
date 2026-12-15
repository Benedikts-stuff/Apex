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
const { AX, db } = require('./_lib.js');
const Copy = require('./_copy.js');
const KEEP_MS = 600000, SETTLE_MS = 120000;
let kept = null, missingAt = null, warned = false;      // kept: { before, t, v }, the wins of the weeks before `before`, asked at t

/* the copy check (api/_copy.js, shared with the board in api/run.js): a week's ride is held against the nearest stored runs of its track,
   bike and weather within 1 s - other riders', and his own from before this week (the week counts only rides of this week). A copy is
   not counted for the week. */
const copied = (o, start) => Copy.copied(o, start);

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
  reset() { kept = null; missingAt = null; warned = false; },      // (for the checks)
  forgetWins() { kept = null; }      // (a player deleted, api/player.js: his wins are counted again without him)
};
