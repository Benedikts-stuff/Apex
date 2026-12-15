/**
 * @fileoverview APEX online: a circuit session's chain, kept by the browser,
 * signed by the server.
 *
 * After each lap the server hands back where its own bike stood at the last
 * checkpoint before the line (api/_verify.js verifyLap), signed with a key
 * only the server knows. The next lap is ridden from there. The browser
 * carries the state but cannot change it: a token that does not match its
 * signature, another player, track, bike or physics, or one that is too old
 * counts for nothing.
 */
'use strict';
const crypto = require('crypto');
const {env, PHYSICS, httpErr} = require('./_lib.js');

// The server's own secret. With none set nothing is signed or read (make
// throws 503, read gives null, ok is false): never a key anyone could know.
const KEY = env('CHAIN_SECRET') || env('SUPABASE_SECRET_KEY') ||
    env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_JWT_SECRET');
let keySaid = false;
// A session's token lasts six hours after its last lap.
const LIFE = 6 * 3600 * 1000;
const b64 = (buf) => Buffer.from(buf)
                         .toString('base64')
                         .replace(/\+/g, '-')
                         .replace(/\//g, '_')
                         .replace(/=+$/, '');
const sign = (s) => {
  if (!KEY) {
    // Said once in the log: route() logs no errors that carry a status.
    if (!keySaid) {
      keySaid = true;
      console.error('apex: no server secret: circuit lap chains answer 503');
    }
    throw httpErr(503, 'chain');
  }
  return b64(
      crypto.createHmac('sha256', 'apex-chain:' + KEY).update(s).digest());
};

/**
 * Makes a signed token for the next lap.
 * @param {{pid: string, track: string, hash: string, bike: string}} who The
 *     player, the track and its print, and the bike.
 * @param {*} state Where the server's bike stood (verifyLap's next).
 * @return {string} The token: base64url body, '.', base64url HMAC-SHA256.
 * @throws {!Error} 503 when the server has no secret to sign with.
 */
function make(who, state) {
  const body = b64(JSON.stringify(Object.assign(
      {v: 1, phys: PHYSICS, exp: Date.now() + LIFE}, who, {s: state})));
  return body + '.' + sign(body);
}
/**
 * Reads a token back, if it is valid for who.
 * @param {*} token The token the browser sent.
 * @param {{pid: string, track: string, hash: string, bike: string}} who Must
 *     match the token's.
 * @return {*} The state, or null for a token with a wrong signature, another
 *     player, track, bike or physics, or one that is too old.
 */
function read(token, who) {
  if (!KEY || typeof token !== 'string' || token.length > 200000) return null;
  const dot = token.indexOf('.');
  if (dot < 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const want = sign(body);
  if (sig.length !== want.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) {
    return null;
  }
  let o;
  try {
    o = JSON.parse(
        Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
            .toString('utf8'));
  } catch (e) {
    return null;
  }
  if (!o || o.v !== 1 || o.phys !== PHYSICS || !(o.exp > Date.now())) {
    return null;
  }
  for (const k of ['pid', 'track', 'hash', 'bike']) {
    if (o[k] !== who[k]) return null;
  }
  return o.s;
}
module.exports = {
  make,
  read,
  ok: !!KEY,
};
