/* APEX online, the weekly challenge (WOCHE) on the server - a leading underscore: Vercel does not make this file a route of its own.
   - the week by the server's clock (js/challenge.js, loaded by api/_lib.js): C.now(), C.current()
   - the wins, counted by the database from challenge_runs (supabase/2026-12-13-challenge.sql, apex_challenge_wins): place 1 of each
     finished week from week 0 that had 3 players or more. No cron: a week is finished once the next has begun, so the wins are asked
     for the weeks before the current one and kept 10 minutes (in this instance's memory) - though not in a week's first 2 minutes,
     while late runs of the week before can still land.
   - the SQL not run yet: PostgREST answers 404 for a function it does not know. That is remembered 10 minutes and said once in the
     log, then asked again, so running the SQL is picked up without a deploy. Any other failure: no wins, said, not kept. */
'use strict';
const { AX, db } = require('./_lib.js');
const KEEP_MS = 600000, SETTLE_MS = 120000;
let kept = null, missingAt = null, warned = false;      // kept: { before, t, v }, the wins of the weeks before `before`, asked at t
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
      if (!C.missing(e)) { console.warn('challenge: no wins (' + e.message + ')'); return {}; }
      missingAt = now;
      if (!warned) { warned = true; console.warn('apex_challenge_wins missing: run supabase/2026-12-13-challenge.sql to switch on the weekly challenge'); }
      return {};
    }
    const v = {};
    for (const r of rows || []) if (r && r.wins >= 1) v[r.player_id] = { wins: r.wins, last: r.last_week };
    if (now - w.start >= SETTLE_MS) kept = { before, t: now, v };
    return v;
  },
  reset() { kept = null; missingAt = null; warned = false; }      // (for the checks)
};
