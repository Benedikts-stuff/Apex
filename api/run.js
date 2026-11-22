/* POST /api/run { player: { id, secret }, track, bike, time, tape } - a finished time trial for the leaderboard.
   The server rides the tape again (api/_verify.js); the time it gets is the one that counts. Only a player's best per track and bike
   is kept, with its tape (the ghost); an older best of his is replaced. Answers with the time, whether it is a new best, and the place. */
'use strict';
const { route, send, db, player, track, httpErr, PHYSICS } = require('./_lib.js');
const { verify } = require('./_verify.js');

module.exports = route(['POST'], async (req, res, body) => {
  const p = await player(body.player);
  const tr = track(String(body.track || '')), bike = String(body.bike || '');
  // one run every few seconds is plenty
  const last = await db('runs?select=created_at&player_id=eq.' + p.id + '&order=created_at.desc&limit=1');
  if (last && last.length && Date.now() - Date.parse(last[0].created_at) < 4000) throw httpErr(429, 'slow down');

  const v = verify(tr, bike, body.tape, typeof body.time === 'number' ? body.time : null);
  if (!v.ok) return send(res, 200, { ok: false, reason: v.reason });
  const timeMs = Math.round(v.time * 1000), tape = body.tape;

  // kept only if it beats this player's best here (supabase/schema.sql apex_submit: run, tape and the old one in one go)
  const [k] = await db('rpc/apex_submit', { method: 'POST', body: { p_player: p.id, p_track: tr.t.id, p_hash: tr.hash, p_bike: bike, p_level: String(tape.level || 'pro'),
    p_elec: tape.elec0 || null, p_time_ms: timeMs, p_physics: PHYSICS, p_snaps: v.snaps, p_tape: JSON.stringify(tape) } }) || [];
  if (!k) throw httpErr(502, 'database');
  const improved = k.o_improved, best = k.o_best_ms, runId = k.o_run_id;
  const [rb] = await db('rpc/apex_rank', { method: 'POST', body: { p_track: tr.t.id, p_hash: tr.hash, p_bike: bike, p_player: p.id } }) || [];
  const [ra] = await db('rpc/apex_rank', { method: 'POST', body: { p_track: tr.t.id, p_hash: tr.hash, p_bike: null, p_player: p.id } }) || [];
  send(res, 200, { ok: true, time: v.time, improved, best, runId, snaps: v.snaps,
    rank: rb ? { place: rb.rank, of: rb.total } : null, rankAll: ra ? { place: ra.rank, of: ra.total } : null });
});
