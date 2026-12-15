/**
 * @fileoverview GET /api/challenge[?player=<id>]: the weekly challenge (WOCHE).
 *
 * The week by the server's clock (js/challenge.js), its list and the week
 * before. Answers {available, now, week, rows, me, of, prev}:
 * - week {index, kw, year, test, start, end, combo: {track, bike, sky}}
 *   (index < 0: a test week); now: the server's clock (ms).
 * - rows: the week's first 50 (apex_challenge_board: each player's best of the
 *   week, fastest first; on the same ms, who rode it first), {place, name, me,
 *   time (s), level, device, steerAssist, badge, wins}: badge the rider's rank
 *   (api/_lib.js standing; null when it could not be had), wins his weekly
 *   wins only when he has any (api/_challenge.js). of: how many players the
 *   week has.
 * - me {place, of, time}: the player's own place this week (a public id only),
 *   null without a time.
 * - prev {index, kw, combo, of, winner}: the week before (none before week 1);
 *   winner {name, time, badge, wins} its place 1 when it had 3 players or more
 *   (wins at least this one: the count may be a few minutes old), null
 *   otherwise.
 * Any database failure (e.g. the SQL not run yet:
 * supabase/2026-12-13-challenge.sql) answers {available: false, now, week}; the
 * game shows the week all the same. Never a secret, never a player id.
 */
'use strict';
const {route, send, db, standing, AX, UUID} = require('./_lib.js');
const C = require('./_challenge.js');
const board = (week, limit) =>
    db('rpc/apex_challenge_board',
       {method: 'POST', body: {p_week: week, p_limit: limit}});
/**
 * Handles GET /api/challenge (see the file overview).
 * @param {!Object} req The request.
 * @param {!Object} res The response.
 * @return {!Promise<void>}
 */
module.exports = route(['GET'], async (req, res) => {
  const q = req.query || {};
  const now = C.now();
  const week = AX.Challenge.week(now);
  const i = week.index;
  const cache = q.player ? 'no-store' : 'public, s-maxage=10';
  // A real uuid only: anything else would be a 400 and a log line per request.
  const player =
      typeof q.player === 'string' && UUID.test(q.player) ? q.player : null;
  // Never fails: {} then.
  const wins = C.wins();
  // The wins' own failure is kept or said before the answer goes; a 404 is the
  // SQL not run yet, said once there.
  const off = async (e) => {
    await wins;
    if (!C.missing(e)) {
      console.warn('challenge: not available (' + e.message + ')');
    }
    send(res, 200, {available: false, now, week}, cache);
  };
  let rows;
  let top;
  let mine;
  try {
    [rows, top] =
        await Promise.all([board(i, 50), i > 0 ? board(i - 1, 1) : null]);
  } catch (e) {
    return off(e);
  }
  rows = rows || [];
  top = (top && top[0]) || null;
  const winner = top && top.total >= 3 ? top : null;
  // Asked alongside the own place.
  const badges = standing([
                   ...new Set(rows.map((r) => r.player_id)
                                  .concat(winner ? [winner.player_id] : [])),
                 ]).catch((e) => {
    console.warn('challenge: no badges (' + e.message + ')');
    return null;
  });
  try {
    [mine] = player ?
        await db(
            'rpc/apex_challenge_place',
            {method: 'POST', body: {p_week: i, p_player: player}}) ||
            [] :
        [];
  } catch (e) {
    return off(e);
  }
  const [S, W] = await Promise.all([badges, wins]);
  const badge = (id) => (S && S[id] && S[id].badge) || null;
  const won = (id) => (W[id] && W[id].wins) || 0;
  let prev = null;
  if (i > 0) {
    const p = AX.Challenge.at(i - 1);
    prev = {
      index: p.index,
      kw: p.kw,
      combo: p.combo,
      of: top ? top.total : 0,
      winner: winner && {
        name: winner.name,
        time: winner.time_ms / 1000,
        badge: badge(winner.player_id),
        wins: Math.max(1, won(winner.player_id)),
      },
    };
  }
  send(
      res, 200, {
        available: true,
        now,
        week,
        rows: rows.map(
            (r) => Object.assign(
                {
                  place: r.rank,
                  name: r.name,
                  me: r.player_id === player,
                  time: r.time_ms / 1000,
                  level: r.level,
                  device: r.device,
                  steerAssist: !!r.steer_assist,
                  badge: badge(r.player_id),
                },
                won(r.player_id) ? {wins: won(r.player_id)} : {})),
        me: mine ?
            {place: mine.rank, of: mine.total, time: mine.time_ms / 1000} :
            null,
        of: rows.length ? rows[0].total : 0,
        prev,
      },
      cache);
});
