/* APEX online - a circuit session's chain, kept by the browser, signed by the server.
   After each lap the server hands back where its own bike stood at the last checkpoint before the line (api/_verify.js verifyLap),
   signed with a key only the server knows. The next lap is ridden from there. The browser carries the state but cannot change it:
   a token that does not match its signature, another player, track, bike or physics, or one that is too old counts for nothing. */
'use strict';
const crypto = require('crypto');
const { env, PHYSICS } = require('./_lib.js');

const KEY = env('CHAIN_SECRET') || env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_JWT_SECRET');
const LIFE = 6 * 3600 * 1000;          // a session's token lasts six hours after its last lap
const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sign = (s) => b64(crypto.createHmac('sha256', 'apex-chain:' + KEY).update(s).digest());

function make(who, state) {
  const body = b64(JSON.stringify(Object.assign({ v: 1, phys: PHYSICS, exp: Date.now() + LIFE }, who, { s: state })));
  return body + '.' + sign(body);
}
/* who: { pid, track, hash, bike } - returns the state, or null */
function read(token, who) {
  if (!KEY || typeof token !== 'string' || token.length > 200000) return null;
  const dot = token.indexOf('.'); if (dot < 0) return null;
  const body = token.slice(0, dot), sig = token.slice(dot + 1), want = sign(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  let o; try { o = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); } catch (e) { return null; }
  if (!o || o.v !== 1 || o.phys !== PHYSICS || !(o.exp > Date.now())) return null;
  for (const k of ['pid', 'track', 'hash', 'bike']) if (o[k] !== who[k]) return null;
  return o.s;
}
module.exports = { make, read, ok: !!KEY };
