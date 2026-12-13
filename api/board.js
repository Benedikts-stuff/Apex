/* GET /api/board?track=pass&bike=corsa|all&player=<id> - the leaderboard of a track (as it is now: its fingerprint),
   each player's best on each bike and in each weather, fastest first (riders: how many players that is); with player: his own (best) place as well.
   A row's steerAssist: ridden with the LENKHILFE (true), without (false), or not known (null: a run from before it was read off the tape).
   A row's badge: its rider's rank (Design G, api/_lib.js standing) for the emblem beside the name; null when it could not be had (the board answers all the same)
   A row's wins: its rider's weekly wins (WOCHE, api/_challenge.js), only when he has any; none when they cannot be had (the rest as ever) */
'use strict';
const { route, send, db, track, standing } = require('./_lib.js');
const C = require('./_challenge.js');
module.exports = route(['GET'], async (req, res) => {
  const q = req.query || {}, tr = track(String(q.track || 'pass')), bike = q.bike && q.bike !== 'all' ? String(q.bike) : null;
  const wins = C.wins().catch(() => ({}));      // (alongside the rest; {} when they cannot be had)
  const rows = await db('rpc/apex_board', { method: 'POST', body: { p_track: tr.t.id, p_hash: tr.hash, p_bike: bike, p_limit: 50 } }) || [];
  const badges = standing([...new Set(rows.map((r) => r.player_id))]).catch((e) => { console.warn('board: no badges (' + e.message + ')'); return null; });      // (alongside the own place)
  let me = null;
  if (q.player && /^[0-9a-f-]{36}$/.test(q.player)) { const [r] = await db('rpc/apex_rank', { method: 'POST', body: { p_track: tr.t.id, p_hash: tr.hash, p_bike: bike, p_player: q.player, p_weather: null } }) || []; if (r) me = { place: r.rank, of: r.total, time: r.time_ms / 1000, runId: r.run_id }; }
  const [S, W] = await Promise.all([badges, wins]), won = (id) => (W[id] && W[id].wins) || 0;
  send(res, 200, { track: tr.t.id, hash: tr.hash, bike: bike || 'all', me, riders: new Set(rows.map((r) => r.player_id)).size,
    rows: rows.map((r) => Object.assign({ place: r.rank, runId: r.run_id, name: r.name, me: r.player_id === q.player, bike: r.bike, weather: r.weather || 'dry', device: r.device || 'keys', steerAssist: r.steer_assist == null ? null : !!r.steer_assist, level: r.level, elec: r.elec, time: r.time_ms / 1000, when: r.created_at, badge: (S && S[r.player_id] && S[r.player_id].badge) || null }, won(r.player_id) ? { wins: won(r.player_id) } : {})) },
  q.player ? 'no-store' : 'public, s-maxage=10');
});
