/* the record crown (Benedikt 14.12.): who holds a track's records as it is now (its print) - top: the fastest run over every bike and
   weather (the all-bikes board's place 1), wet: the fastest in the wet - each { runId, playerId, bike, time } or null where there is none.
   In the board's order (api/apex_board: the time, then the earlier run). Kept 10 s per track (a board is asked for again and again, the
   board itself 10 s at the edge); a failure is not kept (the caller answers without crowns). Public ids only. */
'use strict';
const { db, track } = require('./_lib.js');
const KEPT = new Map(), KEEP_MS = 10000;      // track id -> { t, v }
const one = (id, hash, wet) => db('runs?select=id,player_id,bike,time_ms&track=eq.' + encodeURIComponent(id) + '&track_hash=eq.' + encodeURIComponent(hash) + (wet ? '&weather=eq.wet' : '') + '&order=time_ms.asc,created_at.asc&limit=1')
  .then((r) => (r && r[0] ? { runId: r[0].id, playerId: r[0].player_id, bike: r[0].bike, time: r[0].time_ms / 1000 } : null));
async function records(id) {
  const tr = track(id), k = KEPT.get(tr.t.id), now = Date.now();
  if (k && now - k.t < KEEP_MS) return k.v;
  const [top, wet] = await Promise.all([one(tr.t.id, tr.hash, false), one(tr.t.id, tr.hash, true)]), v = { top, wet };
  KEPT.set(tr.t.id, { t: now, v });
  return v;
}
// a player's crowns on that track: 'top', 'wet', 'both' (two runs of his: the record and, slower, the wet record) or null. A wet run that is
// the record as well is one crown: 'top'
function crownOf(R, playerId) {
  const top = !!(R && R.top && R.top.playerId === playerId), wet = !!(R && R.wet && R.wet.playerId === playerId && !(R.top && R.top.runId === R.wet.runId));
  return top && wet ? 'both' : top ? 'top' : wet ? 'wet' : null;
}
const forget = () => KEPT.clear();      // (the checks: a fresh database)
module.exports = { records, crownOf, forget };
