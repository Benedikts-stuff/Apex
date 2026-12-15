/**
 * @fileoverview APEX online: code shared by the server functions in api/.
 *
 * The leading underscore keeps Vercel from making this file a route of its own.
 * - The game's own physics, loaded from the very files the browser runs, to
 *   ride a submitted tape again.
 * - The database: Supabase's REST interface with the secret key (row level
 *   security keeps the browser out; see supabase/schema.sql).
 * - Players: an id and a secret the browser keeps; the database holds only the
 *   secret's hash.
 */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// The same physics as the game (no rendering in these files).
require('../js/core.js');
require('../js/track.js');
// The medal times and the ranks (Design G), shared with the game. Not physics,
// so not in the fingerprint below.
require('../js/medals.js');
// The weekly challenge's weeks and list (WOCHE), shared with the game: the
// server's clock decides the week. Not physics.
require('../js/challenge.js');
// The real roads (tracks/*.road.js, baked from open data): the manifest
// requires each by a literal path (so Vercel ships them) and each adds itself
// to AX.TRACKS. A road file that fails to load is logged and skipped there; a
// missing manifest is logged here.
let ROADS = {FILES: [], loaded: []};
try {
  ROADS = require('../tracks/roads.js');
} catch (e) {
  console.error('tracks/roads.js did not load: ' + e.message);
}
const ROAD_DIR = path.join(__dirname, '..', 'tracks');
require('../js/input.js');
require('../js/race.js');
require('../js/physics.js');
require('../js/replay.js');
const AX = globalThis.AX;

// Which physics checked a time: a fingerprint of the files that decide how a
// bike rides.
const PHYS_FILES =
    ['core.js', 'track.js', 'input.js', 'physics.js', 'replay.js'];
// The road files count too: a time is only valid on the very road it was
// ridden on.
const PHYSICS = (() => {
  const h = crypto.createHash('sha256');
  for (const f of PHYS_FILES) {
    try {
      h.update(fs.readFileSync(path.join(__dirname, '..', 'js', f)));
    } catch (e) {
      h.update(f);
    }
  }
  for (const f of ROADS.FILES) {
    h.update(f);
    try {
      h.update(fs.readFileSync(path.join(ROAD_DIR, f)));
    } catch (e) {
      // Name only.
    }
  }
  return h.digest('hex').slice(0, 12);
})();

/**
 * Reads a server setting from the environment: APEX_<k>, then <k>, then
 * NEXT_PUBLIC_APEX_<k>.
 * @param {string} k The setting's name, e.g. 'SUPABASE_URL'.
 * @return {string} Its value, or '' when it is not set.
 */
const env = (k) => process.env['APEX_' + k] || process.env[k] ||
    process.env['NEXT_PUBLIC_APEX_' + k] || '';
const SB_URL = env('SUPABASE_URL').replace(/\/+$/, '');
const SB_KEY = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');

/**
 * Asks Supabase REST (PostgREST) with the secret key, e.g.
 * db('runs?select=id&player_id=eq.x'), db('runs', {method: 'POST', body}),
 * db('rpc/apex_board', {method: 'POST', body}).
 * @param {string} q The path and query below /rest/v1/.
 * @param {{method: (string|undefined), body: *, prefer: (string|undefined)}=} o
 *     Optional request options; body is sent as JSON, prefer as the Prefer
 *     header.
 * @return {!Promise<*>} The parsed JSON answer, or null for an empty one.
 *     Throws 503 without a database configured, 502 on a failed request.
 */
async function db(q, o) {
  o = o || {};
  if (!SB_URL || !SB_KEY) throw httpErr(503, 'no database configured');
  const h = {apikey: SB_KEY, 'Content-Type': 'application/json'};
  // A legacy service-role key is a JWT and goes here as well; the new secret
  // keys go only as apikey.
  if (!SB_KEY.startsWith('sb_')) h.Authorization = 'Bearer ' + SB_KEY;
  if (o.prefer) h.Prefer = o.prefer;
  const r = await fetch(SB_URL + '/rest/v1/' + q, {
    method: o.method || 'GET',
    headers: h,
    body: o.body != null ? JSON.stringify(o.body) : undefined,
  });
  const txt = await r.text();
  if (!r.ok) {
    throw httpErr(502, 'database ' + r.status + ': ' + txt.slice(0, 300));
  }
  return txt ? JSON.parse(txt) : null;
}

/**
 * Makes an error that route() answers with its status and message.
 * @param {number} status The HTTP status.
 * @param {string} msg The message the browser gets.
 * @return {!Error} The error, with a status field.
 */
function httpErr(status, msg) {
  const e = new Error(msg);
  e.status = status;
  return e;
}
/**
 * Sends a JSON answer.
 * @param {!Object} res The response.
 * @param {number} status The HTTP status.
 * @param {*} obj The answer, sent as JSON.
 * @param {string=} cache The Cache-Control header (default 'no-store').
 */
function send(res, status, obj, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.end(JSON.stringify(obj));
}
/**
 * Wraps a handler in the error handling every route needs: a wrong method is
 * 405, a string body is parsed as JSON, an error with a status is answered
 * with its message, any other is a logged 500 'server'.
 * @param {!Array<string>} methods The HTTP methods allowed.
 * @param {function(!Object, !Object, !Object): !Promise<*>} fn The handler,
 *     called with the request, the response and the body ({} without one).
 * @return {function(!Object, !Object): !Promise<*>} The request handler.
 */
const route = (methods, fn) => async (req, res) => {
  try {
    if (!methods.includes(req.method)) return send(res, 405, {error: 'method'});
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e) {
        body = null;
      }
    }
    await fn(req, res, body || {});
  } catch (e) {
    send(res, e.status || 500, {error: e.status ? e.message : 'server'});
    if (!e.status) console.error(e);
  }
};

/**
 * @param {*} s The text to hash.
 * @return {string} The SHA-256 of String(s), as hex.
 */
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/**
 * The player a request comes from, checked against the database.
 * @param {*} p The request's {id, secret}.
 * @return {!Promise<!Object>} The players row {id, name, secret_hash}. Throws
 *     401 'player' when the id or secret is malformed or does not match.
 */
async function player(p) {
  if (!p || typeof p.id !== 'string' || !UUID.test(p.id) ||
      typeof p.secret !== 'string' || p.secret.length < 20) {
    throw httpErr(401, 'player');
  }
  const rows = await db('players?select=id,name,secret_hash&id=eq.' + p.id);
  if (!rows || !rows.length || rows[0].secret_hash !== sha(p.secret)) {
    throw httpErr(401, 'player');
  }
  return rows[0];
}
/**
 * A name as it may stand on the board: 2-16 printable characters, single
 * spaces, no word from the list (js/names.js).
 * @param {*} n The name as sent.
 * @return {string} The cleaned name. Throws 400 'name' when it does not pass.
 */
function cleanName(n) {
  n = String(n || '')
          .normalize('NFC')
          .replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
  if (n.length < 2 || n.length > 16) throw httpErr(400, 'name');
  if (rude(n)) throw httpErr(400, 'name');
  return n;
}
// Names nobody should find on a public leaderboard (slurs, insults, Nazi
// words). The list and its folding are shared with the game, which shows other
// riders' names from a lobby or the public lobby list only when they pass
// (js/names.js).
require('../js/names.js');
const rude = AX.Names.rude;

// How often one player or one address may ask for the expensive things (a run
// ridden again, a new player): a counter in the database (supabase/schema.sql,
// apex_hit), since every request may land on another server instance. If that
// function is not there yet (the SQL not run again since it came), the limit is
// skipped and said once in the log; the game keeps working. The addresses are
// hashed with the server's own secret (the same ones the database key and the
// chain accept); with none set, ipKey refuses (503) rather than hash with a
// salt anyone could read here, and says so once in the log (route() logs no
// errors that carry a status).
const SALT = env('CHAIN_SECRET') || env('SUPABASE_SECRET_KEY') ||
    env('SUPABASE_SERVICE_ROLE_KEY');
let saltSaid = false;
const ipOf = (req) => String(
    (req.headers &&
     (req.headers['x-real-ip'] ||
      String(req.headers['x-forwarded-for'] || '').split(',')[0].trim())) ||
    (req.socket && req.socket.remoteAddress) || '?');
/**
 * A salted hash of the request's address, for the rate limits. The address
 * itself is never stored.
 * @param {!Object} req The request.
 * @return {string} 24 hex characters.
 * @throws {!Error} 503 when the server has no secret (CHAIN_SECRET,
 *     SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY) to salt it with.
 */
const ipKey = (req) => {
  if (!SALT) {
    if (!saltSaid) {
      saltSaid = true;
      console.error(
          'apex: no server secret (CHAIN_SECRET, SUPABASE_SECRET_KEY or ' +
          'SUPABASE_SERVICE_ROLE_KEY): new players and runs answer 503');
    }
    throw httpErr(503, 'no server secret');
  }
  return sha('apex-ip:' + SALT + ':' + ipOf(req)).slice(0, 24);
};
let hitMissing = false;
/**
 * Counts a hit against a rate limit (apex_hit); skipped when the function is
 * missing from the database.
 * @param {string} key What is counted, e.g. 'run:<player id>'.
 * @param {number} windowSec The window [s].
 * @param {number} max The hits allowed in the window.
 * @return {!Promise<void>} Rejects with 429 'slow down' past the limit.
 */
async function limit(key, windowSec, max) {
  if (hitMissing) return;
  let ok;
  try {
    ok = await db(
        'rpc/apex_hit',
        {method: 'POST', body: {p_key: key, p_window: windowSec, p_max: max}});
  } catch (e) {
    if (/database 404/.test(e.message)) {
      hitMissing = true;
      console.warn(
          'apex_hit missing: run supabase/schema.sql again to switch on the rate limits');
      return;
    }
    throw e;
  }
  if (ok === false) throw httpErr(429, 'slow down');
}

const tracks = {};
/**
 * A track, built once per instance, with its print.
 * @param {string} id The track's id.
 * @return {{t: !Object, hash: string}} The AX.Track and its print
 *     (AX.trackPrint). Throws 400 'track' for an unknown id.
 */
function track(id) {
  if (!AX.TRACKS[id]) throw httpErr(400, 'track');
  if (!tracks[id]) {
    const t = new AX.Track(id);
    tracks[id] = {t, hash: AX.trackPrint(t)};
  }
  return tracks[id];
}

// The ranks (Design G): a player's standing from his runs. Every run is
// verified (only apex_submit writes them, after the tape was ridden again) and
// counted only on each track as it is now (its print: runs on an older version
// stay in the table) and only for the game's bikes. js/medals.js: the best tier
// on each track over every bike and weather, the rank from those. bests: the
// best time per track and bike (either weather).
// A few players per request: PostgREST answers at most 1000 rows, and a player
// has at most one run per track, bike and weather on the current prints (e.g. 7
// tracks x 9 bikes x 2 weathers = 126: 7 players per request, 882 rows). So as
// many players per request as fit, from the counts; an 8th track or an 11th
// bike asks for fewer.
let PRINTS = null;
/**
 * The current print of every track, by id. Builds all tracks on the first
 * call (~2 s, once).
 * @return {!Object<string, string>} Track id -> print.
 */
const prints = () => PRINTS ||
    (PRINTS = Object.fromEntries(AX.TRACK_ORDER.filter((id) => AX.TRACKS[id])
                                     .map((id) => [id, track(id).hash])));
const perAsk = () => Math.max(
    1,
    Math.floor(
        1000 /
        (Object.keys(prints()).length * Object.keys(AX.BIKES).length * 2)));
// id -> {t, v}: a standing kept 60 s (a board asks for the same riders again
// and again).
const KEPT = new Map();
const KEEP_MS = 60000;
/**
 * The ranks (Design G) of a few players from their verified runs.
 * @param {*} ids The player ids; anything that is not a UUID is skipped.
 * @param {{fresh: (boolean|undefined)}=} opts fresh: ask the database, not the
 *     standing kept 60 s, and keep nothing (any ids a browser sends); only the
 *     riders on the boards are kept.
 * @return {!Promise<!Object<string, !Object>>} Player id -> {badge, tiers,
 *     bests}: badge the rank, tiers track -> tier, bests track -> bike ->
 *     time [s].
 */
async function standing(ids, opts) {
  const fresh = !!(opts && opts.fresh);
  const now = Date.now();
  const out = {};
  const ask = [];
  for (const id of new Set(Array.isArray(ids) ? ids : [])) {
    // Straight into the request below: nothing but an id.
    if (typeof id !== 'string' || !UUID.test(id)) continue;
    const k = fresh ? null : KEPT.get(id);
    if (k && now - k.t < KEEP_MS) {
      out[id] = k.v;
    } else {
      ask.push(id);
    }
  }
  if (!ask.length) return out;
  const P = prints();
  const hashes = Object.values(P).join(',');
  const parts = [];
  const per = perAsk();
  for (let i = 0; i < ask.length; i += per) {
    parts.push(ask.slice(i, i + per));
  }
  const got = await Promise.all(parts.map(
      (p) => db(
          'runs?select=player_id,track,track_hash,bike,time_ms&player_id=in.(' +
          p.join(',') + ')&track_hash=in.(' + hashes + ')')));
  const by = new Map();
  for (const r of [].concat(...got.map((g) => g || []))) {
    if (!r || P[r.track] !== r.track_hash ||
        !Object.prototype.hasOwnProperty.call(AX.BIKES, r.bike) ||
        !Number.isFinite(r.time_ms)) {
      continue;
    }
    if (!by.has(r.player_id)) by.set(r.player_id, []);
    by.get(r.player_id)
        .push({track: r.track, bike: r.bike, time: r.time_ms / 1000});
  }
  for (const id of ask) {
    const runs = by.get(id) || [];
    const bests = {};
    const tiers = AX.Medals.tiers(runs);
    for (const r of runs) {
      const b = bests[r.track] || (bests[r.track] = {});
      if (!(b[r.bike] <= r.time)) b[r.bike] = r.time;
    }
    out[id] = {badge: AX.Medals.rank(tiers), tiers, bests};
    if (!fresh) KEPT.set(id, {t: now, v: out[id]});
  }
  return out;
}
/**
 * Drops a player's kept standing, e.g. after his own new best, so the next
 * board asks the database again.
 * @param {string} id The player id.
 */
const forget = (id) => {
  KEPT.delete(id);
};

module.exports = {
  ROADS,
  AX,
  PHYSICS,
  db,
  send,
  route,
  httpErr,
  sha,
  UUID,
  player,
  cleanName,
  rude,
  limit,
  ipKey,
  track,
  prints,
  standing,
  forget,
  env,
  SB_URL,
};
