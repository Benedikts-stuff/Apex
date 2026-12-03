/* GET /api/board?track=pass&bike=corsa|all&player=<id> - the leaderboard of a track (as it is now: its fingerprint),
   each player's best on each bike and in each weather, fastest first (riders: how many players that is); with player: his own (best) place as well.
   A row's steerAssist: ridden with the LENKHILFE (true), without (false), or not known (null: a run from before it was read off the tape) */
'use strict';
const { route, send, db, track } = require('./_lib.js');
module.exports = route(['GET'], async (req, res) => {
  const q = req.query || {}, tr = track(String(q.track || 'pass')), bike = q.bike && q.bike !== 'all' ? String(q.bike) : null;
  const rows = await db('rpc/apex_board', { method: 'POST', body: { p_track: tr.t.id, p_hash: tr.hash, p_bike: bike, p_limit: 50 } }) || [];
  let me = null;
  if (q.player && /^[0-9a-f-]{36}$/.test(q.player)) { const [r] = await db('rpc/apex_rank', { method: 'POST', body: { p_track: tr.t.id, p_hash: tr.hash, p_bike: bike, p_player: q.player, p_weather: null } }) || []; if (r) me = { place: r.rank, of: r.total, time: r.time_ms / 1000, runId: r.run_id }; }
  send(res, 200, { track: tr.t.id, hash: tr.hash, bike: bike || 'all', me, riders: new Set(rows.map((r) => r.player_id)).size,
    rows: rows.map((r) => ({ place: r.rank, runId: r.run_id, name: r.name, me: r.player_id === q.player, bike: r.bike, weather: r.weather || 'dry', device: r.device || 'keys', steerAssist: r.steer_assist == null ? null : !!r.steer_assist, level: r.level, elec: r.elec, time: r.time_ms / 1000, when: r.created_at })) },
  q.player ? 'no-store' : 'public, s-maxage=10');
});
