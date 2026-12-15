/**
 * @fileoverview The record crown: who holds a track's records as the track is
 * now (its print, the track hash).
 *
 * top: the fastest run over every bike and weather (place 1 of the all-bikes
 * board). wet: the fastest run in the wet. Each is
 * {runId, playerId, bike, time} (time in seconds) or null where there is none.
 * Ties go by the board's order (api/apex_board: the time, then the earlier
 * run). Kept 10 s per track: a board is asked for again and again, and the
 * board itself is kept 10 s at the edge. A failure is not kept (the caller
 * answers without crowns). Public ids only.
 */
'use strict';
const {db, track} = require('./_lib.js');
// track id -> {t: when kept (Date.now() [ms]), v: the records}
const KEPT = new Map();
const KEEP_MS = 10000;
// The fastest run of a track print, in the wet only when wet is true.
const one = (id, hash, wet) =>
    db('runs?select=id,player_id,bike,time_ms&track=eq.' +
       encodeURIComponent(id) + '&track_hash=eq.' + encodeURIComponent(hash) +
       (wet ? '&weather=eq.wet' : '') +
       '&order=time_ms.asc,created_at.asc&limit=1')
        .then(
            (r) =>
                (r && r[0] ? {
                  runId: r[0].id,
                  playerId: r[0].player_id,
                  bike: r[0].bike,
                  time: r[0].time_ms / 1000,
                } :
                             null));

/**
 * The records of a track as it is now, from the 10 s cache when fresh.
 * @param {string} id Track id.
 * @return {!Promise<{top: ?Object, wet: ?Object}>} Each record is
 *     {runId, playerId, bike, time} (time in seconds), or null when there is
 *     none. Rejects on a database failure (nothing is kept then).
 */
async function records(id) {
  const tr = track(id);
  const k = KEPT.get(tr.t.id);
  const now = Date.now();
  if (k && now - k.t < KEEP_MS) return k.v;
  const [top, wet] = await Promise.all(
      [one(tr.t.id, tr.hash, false), one(tr.t.id, tr.hash, true)]);
  const v = {top, wet};
  KEPT.set(tr.t.id, {t: now, v});
  return v;
}

/**
 * A player's crowns on a track. 'both' means two of the player's runs: the
 * record and, slower, the wet record. A wet run that is the record as well is
 * one crown: 'top'.
 * @param {?{top: ?Object, wet: ?Object}} R The track's records (records()).
 * @param {string} playerId The player.
 * @return {?string} 'top', 'wet', 'both', or null for no crown.
 */
function crownOf(R, playerId) {
  const top = !!(R && R.top && R.top.playerId === playerId);
  const wet =
      !!(R && R.wet && R.wet.playerId === playerId &&
         !(R.top && R.top.runId === R.wet.runId));
  return top && wet ? 'both' : top ? 'top' : wet ? 'wet' : null;
}

/**
 * Empties the cache, for the checks (a fresh database).
 */
const forget = () => KEPT.clear();
module.exports = {
  records,
  crownOf,
  forget,
};
