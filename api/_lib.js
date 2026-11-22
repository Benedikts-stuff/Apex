/* APEX online - shared by the server functions in api/ (a leading underscore: Vercel does not make this file a route of its own).
   - the game's own physics, loaded from the very files the browser runs, to ride a submitted tape again
   - the database: Supabase's REST interface, with the secret key (row level security keeps the browser out; see supabase/schema.sql)
   - players: an id and a secret the browser keeps; the database holds only the secret's hash */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// the same physics as the game (no rendering in these files)
require('../js/core.js'); require('../js/track.js'); require('../js/input.js'); require('../js/race.js'); require('../js/physics.js'); require('../js/replay.js');
const AX = globalThis.AX;

// which physics checked a time: a fingerprint of the files that decide how a bike rides
const PHYS_FILES = ['core.js', 'track.js', 'input.js', 'physics.js', 'replay.js'];
const PHYSICS = (() => { const h = crypto.createHash('sha256'); for (const f of PHYS_FILES) { try { h.update(fs.readFileSync(path.join(__dirname, '..', 'js', f))); } catch (e) { h.update(f); } } return h.digest('hex').slice(0, 12); })();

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
// a name as it may stand on the board: 2-16 printable characters, single spaces
function cleanName(n) {
  n = String(n || '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 16) throw httpErr(400, 'name');
  return n;
}

const tracks = {};
function track(id) {
  if (!AX.TRACKS[id]) throw httpErr(400, 'track');
  if (!tracks[id]) { const t = new AX.Track(id); tracks[id] = { t, hash: AX.trackPrint(t) }; }
  return tracks[id];
}

module.exports = { AX, PHYSICS, db, send, route, httpErr, sha, player, cleanName, track, env, SB_URL };
