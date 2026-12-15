/* APEX online - shared by the server functions in api/ (a leading underscore: Vercel does not make this file a route of its own).
   - the game's own physics, loaded from the very files the browser runs, to ride a submitted tape again
   - the database: Supabase's REST interface, with the secret key (row level security keeps the browser out; see supabase/schema.sql)
   - players: an id and a secret the browser keeps; the database holds only the secret's hash */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// the same physics as the game (no rendering in these files)
require('../js/core.js'); require('../js/track.js');
require('../js/medals.js');      // the medal times and the ranks (Design G), shared with the game; not physics (not in the fingerprint below)
require('../js/challenge.js');   // the weekly challenge's weeks and list (WOCHE), shared with the game: the server's clock decides the week; not physics
// the real roads (tracks/*.road.js, baked from open data): the manifest requires each by a literal path (so Vercel ships them) and each
// adds itself to AX.TRACKS. A road file that fails to load is logged and skipped there; a missing manifest is logged here.
let ROADS = { FILES: [], loaded: [] };
try { ROADS = require('../tracks/roads.js'); } catch (e) { console.error('tracks/roads.js did not load: ' + e.message); }
const ROAD_DIR = path.join(__dirname, '..', 'tracks');
require('../js/input.js'); require('../js/race.js'); require('../js/physics.js'); require('../js/replay.js');
const AX = globalThis.AX;

// which physics checked a time: a fingerprint of the files that decide how a bike rides
const PHYS_FILES = ['core.js', 'track.js', 'input.js', 'physics.js', 'replay.js'];
// the road files count too: a time is only valid on the very road it was ridden on
const PHYSICS = (() => { const h = crypto.createHash('sha256'); for (const f of PHYS_FILES) { try { h.update(fs.readFileSync(path.join(__dirname, '..', 'js', f))); } catch (e) { h.update(f); } } for (const f of ROADS.FILES) { h.update(f); try { h.update(fs.readFileSync(path.join(ROAD_DIR, f))); } catch (e) { /* name only */ } } return h.digest('hex').slice(0, 12); })();

const env = (k) => process.env['APEX_' + k] || process.env[k] || process.env['NEXT_PUBLIC_APEX_' + k] || '';
const SB_URL = env('SUPABASE_URL').replace(/\/+$/, '');
const SB_KEY = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');

/* Supabase REST (PostgREST): db('runs?select=id&player_id=eq.x'), db('runs', { method: 'POST', body }) , db('rpc/apex_board', { method: 'POST', body }) */
async function db(q, o) {
  o = o || {};
  if (!SB_URL || !SB_KEY) throw httpErr(503, 'no database configured');
  const h = { apikey: SB_KEY, 'Content-Type': 'application/json' };
  if (!SB_KEY.startsWith('sb_')) h.Authorization = 'Bearer ' + SB_KEY;      // a legacy service-role key is a JWT and goes here as well; the new secret keys only as apikey
  if (o.prefer) h.Prefer = o.prefer;
  const r = await fetch(SB_URL + '/rest/v1/' + q, { method: o.method || 'GET', headers: h, body: o.body != null ? JSON.stringify(o.body) : undefined });
  const txt = await r.text();
  if (!r.ok) throw httpErr(502, 'database ' + r.status + ': ' + txt.slice(0, 300));
  return txt ? JSON.parse(txt) : null;
}

function httpErr(status, msg) { const e = new Error(msg); e.status = status; return e; }
function send(res, status, obj, cache) {
  res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.end(JSON.stringify(obj));
}
// a handler with the error handling every route needs
const route = (methods, fn) => async (req, res) => {
  try {
    if (!methods.includes(req.method)) return send(res, 405, { error: 'method' });
    let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
    await fn(req, res, body || {});
  } catch (e) { send(res, e.status || 500, { error: e.status ? e.message : 'server' }); if (!e.status) console.error(e); }
};

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// the player a request comes from: { id, secret } checked against the database
async function player(p) {
  if (!p || typeof p.id !== 'string' || !UUID.test(p.id) || typeof p.secret !== 'string' || p.secret.length < 20) throw httpErr(401, 'player');
  const rows = await db('players?select=id,name,secret_hash&id=eq.' + p.id);
  if (!rows || !rows.length || rows[0].secret_hash !== sha(p.secret)) throw httpErr(401, 'player');
  return rows[0];
}
// a name as it may stand on the board: 2-16 printable characters, single spaces, nothing from the list below
function cleanName(n) {
  n = String(n || '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 16) throw httpErr(400, 'name');
  if (rude(n)) throw httpErr(400, 'name');
  return n;
}
/* names nobody should find on a public leaderboard: slurs, insults, Nazi words (German and English). Looked for inside the
   name once it is folded - lower case, accents off, digits and signs read as the letters they stand in for, doubled letters
   single, everything else dropped - so 'N4Z1', 'H.i.t.l.e.r' or 'Fuuuck' do not get through. Kept to words that rarely sit
   inside an ordinary name. */
const RUDE = ['nigger', 'niger', 'niga', 'neger', 'faget', 'fagot', 'kike', 'chink', 'retard', 'whore', 'cunt', 'fuck', 'motherfuck',
  'nazi', 'hitler', 'heilhit', 'siegheil', 'judensau', 'holocaust', 'hurensohn', 'hurenson', 'fotze', 'wichser', 'misgeburt',
  'spast', 'schwuchtel', 'kanake', 'kanacke', 'bimbo', 'tunte', 'arschloch', 'schlampe', 'penis', 'vagina', 'pussy', 'porn',
  // 15.12. (tools/net/names.check.js): what got through before
  'fick', 'fck', 'bitch', 'bastard', 'nutte', 'pimmel', 'titten', 'asshole', 'auschwitz', 'behindert', 'killyourself', 'wixer'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't' };
function rude(n) {
  const f = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[0-9@$!|+]/g, (c) => LEET[c])
    .replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
  return RUDE.some((w) => f.includes(w.replace(/(.)\1+/g, '$1')));
}

/* how often one player or one address may ask for the expensive things (a run ridden again, a new player): a counter in the
   database (supabase/schema.sql, apex_hit), since every request may land on another server instance. Should that function not
   be there yet (the SQL not run again since it came), the limit is skipped and said so once in the log - the game keeps working. */
const SALT = env('CHAIN_SECRET') || env('SUPABASE_SECRET_KEY') || 'apex';
const ipOf = (req) => String((req.headers && (req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim())) || (req.socket && req.socket.remoteAddress) || '?');
const ipKey = (req) => sha('apex-ip:' + SALT + ':' + ipOf(req)).slice(0, 24);      // the address itself is never stored
let hitMissing = false;
async function limit(key, windowSec, max) {
  if (hitMissing) return;
  let ok;
  try { ok = await db('rpc/apex_hit', { method: 'POST', body: { p_key: key, p_window: windowSec, p_max: max } }); }
  catch (e) { if (/database 404/.test(e.message)) { hitMissing = true; console.warn('apex_hit missing: run supabase/schema.sql again to switch on the rate limits'); return; } throw e; }
  if (ok === false) throw httpErr(429, 'slow down');
}

const tracks = {};
function track(id) {
  if (!AX.TRACKS[id]) throw httpErr(400, 'track');
  if (!tracks[id]) { const t = new AX.Track(id); tracks[id] = { t, hash: AX.trackPrint(t) }; }
  return tracks[id];
}

/* the ranks (Design G): a player's standing from his runs - every one verified (only apex_submit writes them, after the tape was
   ridden again) - counted only on each track as it is now (its print: runs on an older version stay in the table) and only for the
   game's bikes. js/medals.js: the best tier on each track over every bike and weather, the rank from those; bests: the best time per
   track and bike (either weather). A few players a request: PostgREST answers 1000 rows at the most and a player has one run per track,
   bike and weather at the most on the current prints (7 tracks x 9 bikes x 2 weathers = 126 today: 7 players a request, 882 rows), so
   as many players a request as fit, from the counts - an 8th track or an 11th bike asks for fewer. */
let PRINTS = null;
const prints = () => PRINTS || (PRINTS = Object.fromEntries(AX.TRACK_ORDER.filter((id) => AX.TRACKS[id]).map((id) => [id, track(id).hash])));      // (all tracks built: ~2 s once)
const perAsk = () => Math.max(1, Math.floor(1000 / (Object.keys(prints()).length * Object.keys(AX.BIKES).length * 2)));
const KEPT = new Map(), KEEP_MS = 60000;      // id -> { t, v }: a standing kept 60 s (a board asks for the same riders again and again)
async function standing(ids, opts) {
  const fresh = !!(opts && opts.fresh), now = Date.now(), out = {}, ask = [];
  for (const id of new Set(Array.isArray(ids) ? ids : [])) {
    if (typeof id !== 'string' || !UUID.test(id)) continue;      // (straight into the request below: nothing but an id)
    const k = fresh ? null : KEPT.get(id);
    if (k && now - k.t < KEEP_MS) out[id] = k.v; else ask.push(id);
  }
  if (!ask.length) return out;
  const P = prints(), hashes = Object.values(P).join(','), parts = [], per = perAsk();
  for (let i = 0; i < ask.length; i += per) parts.push(ask.slice(i, i + per));
  const got = await Promise.all(parts.map((p) => db('runs?select=player_id,track,track_hash,bike,time_ms&player_id=in.(' + p.join(',') + ')&track_hash=in.(' + hashes + ')')));
  const by = new Map();
  for (const r of [].concat(...got.map((g) => g || []))) {
    if (!r || P[r.track] !== r.track_hash || !Object.prototype.hasOwnProperty.call(AX.BIKES, r.bike) || !Number.isFinite(r.time_ms)) continue;
    if (!by.has(r.player_id)) by.set(r.player_id, []);
    by.get(r.player_id).push({ track: r.track, bike: r.bike, time: r.time_ms / 1000 });
  }
  for (const id of ask) {
    const runs = by.get(id) || [], bests = {}, tiers = AX.Medals.tiers(runs);
    for (const r of runs) { const b = bests[r.track] || (bests[r.track] = {}); if (!(b[r.bike] <= r.time)) b[r.bike] = r.time; }
    out[id] = { badge: AX.Medals.rank(tiers), tiers, bests };
    if (!fresh) KEPT.set(id, { t: now, v: out[id] });      // (a fresh ask - any ids a browser sends - is not kept: only the riders on the boards are)
  }
  return out;
}
const forget = (id) => { KEPT.delete(id); };      // (his own new best: the next board asks again)

module.exports = { ROADS, AX, PHYSICS, db, send, route, httpErr, sha, UUID, player, cleanName, rude, limit, ipKey, track, prints, standing, forget, env, SB_URL };
