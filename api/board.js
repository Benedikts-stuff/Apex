/**
 * @fileoverview GET /api/board: the leaderboard of a track.
 *
 *     GET /api/board?track=pass&bike=corsa|all&player=<id>
 *
 * The track as it is now (its fingerprint): each player's best on each bike
 * and in each weather, fastest first (riders: how many players that is). With
 * player: his own (best) place as well.
 * - A row's steerAssist: ridden with the LENKHILFE (true), without (false), or
 *   not known (null: a run from before it was read off the tape).
 * - A row's badge: its rider's rank (Design G, api/_lib.js standing); null when
 *   it could not be had (the board answers all the same). The game up to v288
 *   drew it beside the name; since then that is the time's medal.
 * - A row's wins: its rider's weekly wins (WOCHE, api/_challenge.js), only when
 *   he has any; none when they cannot be had (the rest as ever).
 * - rec: the track's records for the crown (api/_records.js), on every board,
 *   a bike's too. top: the run id of the record over every bike and weather.
 *   wet: the wet record {runId, name, bike, time} (its name from the rows, else
 *   from players). null where there is none; wet is null as well when the
 *   record itself is wet. No rec when they cannot be had (the rest as ever).
 */
'use strict';
const {route, send, db, track, standing} = require('./_lib.js');
const C = require('./_challenge.js');
const Rec = require('./_records.js');
/**
 * Handles GET /api/board (see the file overview).
 * @param {!Object} req The request.
 * @param {!Object} res The response.
 * @return {!Promise<void>}
 */
module.exports = route(['GET'], async (req, res) => {
  const q = req.query || {};
  const tr = track(String(q.track || 'pass'));
  const bike = q.bike && q.bike !== 'all' ? String(q.bike) : null;
  // Asked alongside the rest; {} when they cannot be had.
  const wins = C.wins().catch(() => ({}));
  const recs = Rec.records(tr.t.id).catch((e) => {
    console.warn('board: no records (' + e.message + ')');
    return null;
  });
  const rows =
      await db('rpc/apex_board', {
        method: 'POST',
        body: {p_track: tr.t.id, p_hash: tr.hash, p_bike: bike, p_limit: 50},
      }) ||
      [];
  // Asked alongside the own place.
  const badges =
      standing([...new Set(rows.map((r) => r.player_id))]).catch((e) => {
        console.warn('board: no badges (' + e.message + ')');
        return null;
      });
  let me = null;
  if (q.player && /^[0-9a-f-]{36}$/.test(q.player)) {
    const [r] = await db('rpc/apex_rank', {
                  method: 'POST',
                  body: {
                    p_track: tr.t.id,
                    p_hash: tr.hash,
                    p_bike: bike,
                    p_player: q.player,
                    p_weather: null,
                  },
                }) ||
        [];
    if (r) {
      me =
          {place: r.rank, of: r.total, time: r.time_ms / 1000, runId: r.run_id};
    }
  }
  const [S, W, R] = await Promise.all([badges, wins, recs]);
  const won = (id) => (W[id] && W[id].wins) || 0;
  let rec;
  if (R) {
    const w = R.wet && !(R.top && R.top.runId === R.wet.runId) ? R.wet : null;
    const row = w && rows.find((r) => r.run_id === w.runId);
    let name = row ? row.name : null;
    if (w && !row) {
      const [p] = await db('players?select=id,name&id=in.(' + w.playerId + ')')
                      .catch(() => null) ||
          [];
      name = p ? p.name : null;
    }
    rec = {
      top: R.top ? R.top.runId : null,
      wet: w && name != null ?
          {runId: w.runId, name, bike: w.bike, time: w.time} :
          null,
    };
  }
  send(
      res, 200,
      Object.assign(
          {
            track: tr.t.id,
            hash: tr.hash,
            bike: bike || 'all',
            me,
            riders: new Set(rows.map((r) => r.player_id)).size,
            rows:
                rows.map(
                    (r) =>
                        Object.assign(
                            {
                              place: r.rank,
                              runId: r.run_id,
                              name: r.name,
                              me: r.player_id === q.player,
                              bike: r.bike,
                              weather: r.weather || 'dry',
                              device: r.device || 'keys',
                              steerAssist: r.steer_assist == null ?
                                  null :
                                  !!r.steer_assist,
                              level: r.level,
                              elec: r.elec,
                              time: r.time_ms / 1000,
                              when: r.created_at,
                              badge: (S && S[r.player_id] &&
                                      S[r.player_id].badge) ||
                                  null,
                            },
                            won(r.player_id) ? {wins: won(r.player_id)} : {})),
          },
          rec ? {rec} : {}),
      q.player ? 'no-store' : 'public, s-maxage=10');
});
