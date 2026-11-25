/* GET /api/ghost?run=<id> - a leaderboard entry's tape, to ride against as a ghost: { run: { bike, weather, level, time, name }, tape } */
'use strict';
const zlib = require('zlib');
const { route, send, db, httpErr } = require('./_lib.js');
const unpack = (d) => (d.startsWith('gz:') ? JSON.parse(zlib.gunzipSync(Buffer.from(d.slice(3), 'base64')).toString('utf8')) : JSON.parse(d));      // stored compressed (or, older ones, as plain JSON)
module.exports = route(['GET'], async (req, res) => {
  const id = parseInt((req.query || {}).run, 10); if (!(id > 0)) throw httpErr(400, 'run');
  const runs = await db('runs?select=id,bike,weather,level,elec,time_ms,player_id,track&id=eq.' + id);
  if (!runs || !runs.length) throw httpErr(404, 'gone');
  const [tp] = await db('tapes?select=data&run_id=eq.' + id) || [];
  const [pl] = await db('players?select=name&id=eq.' + runs[0].player_id) || [];
  if (!tp) throw httpErr(404, 'gone');
  const r = runs[0];
  send(res, 200, { run: { id: r.id, track: r.track, bike: r.bike, weather: r.weather || 'dry', level: r.level, elec: r.elec, time: r.time_ms / 1000, name: pl ? pl.name : '?' }, tape: unpack(tp.data) }, 'public, max-age=86400, immutable');
});
