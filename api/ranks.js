/**
 * @fileoverview GET /api/ranks: the ranks (Design G) of a few players.
 *
 *     GET /api/ranks?ids=<id>,<id>,..[&code=<lobby code>&pf=<proof>,<proof>,..]
 *
 * For the emblem beside a name: one's own (the menu, the results) or the
 * riders in a lobby. Answers {players: {<id>: {name, badge, tiers, bests}}}:
 * badge 'beginner' | 'intermediate' | 'expert' | 'alien', tiers {track:
 * 'a'|'g'|'s'|'b'}, bests {track: {bike: s}}, from the verified runs on the
 * tracks as they are now (api/_lib.js standing), always asked for afresh. The
 * name is the one on the server.
 *
 * A lobby asks with its code and each rider's proof from his presence (pf, by
 * position with ids). Every player answered then has proven: true only where
 * his pf is the proof his own browser makes from his secret for this code and
 * his id on the server's day, the one before or the one after
 * (js/online.js lobbyProof: the first 32 hex of HMAC-SHA256 of 'apex-lobby|' +
 * code + '|' + id + '|' + day, keyed with his secret's SHA-256 as the players
 * table holds it). So an id and a name copied from another rider into
 * localStorage show no emblem (an id alone proves nothing, nor does a name). A
 * code that is no lobby code (5 of A-Z 0-9): proven false for all; without a
 * code no proven at all.
 *
 * Public ids and proofs only, never a secret: the secret's hash is read only
 * to check a proof, never sent, kept or logged. A pair whose id is not an id
 * is left out with its pf, a repeated id keeps its first pair, at most 8 pairs
 * (the first 8), an id without a player is left out of the answer; none left:
 * {players: {}}.
 *
 * A player with weekly wins (WOCHE, api/_challenge.js) has wins and lastWin
 * (the latest won week's index) as well; none when they cannot be had (the
 * rest as ever).
 *
 * With track (a lobby's track): every player answered who holds that track's
 * record has crown: 'top' (the record over every bike and weather), 'wet' (the
 * wet record) or 'both' (api/_records.js crownOf); a lobby shows it only with
 * proven true. A track that is none, or records that cannot be had: no crown
 * at all (the rest as ever).
 */
'use strict';
const crypto = require('crypto');
const {route, send, db, UUID, standing, AX} = require('./_lib.js');
const C = require('./_challenge.js');
const Rec = require('./_records.js');
const CODE = /^[A-Z0-9]{5}$/;
const PF = /^[0-9a-f]{32}$/;
const DAY = 86400000;
const proof = (k, code, id, d) =>
    crypto.createHmac('sha256', k)
        .update('apex-lobby|' + code + '|' + id + '|' + d)
        .digest('hex')
        .slice(0, 32);
// Constant-time string compare.
const same = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
/**
 * Handles GET /api/ranks (see the file overview).
 * @param {!Object} req The request.
 * @param {!Object} res The response.
 * @return {!Promise<void>}
 */
const api = module.exports = route(['GET'], async (req, res) => {
  const q = req.query || {};
  const pfs = String(q.pf || '').split(',');
  const seen = new Set();
  const pairs = [];
  // A pf by its id's place, before anything is dropped; taken as it is.
  String(q.ids || '').split(',').forEach((s, i) => {
    s = s.trim();
    if (UUID.test(s) && !seen.has(s)) {
      seen.add(s);
      pairs.push([s, pfs[i] || '']);
    }
  });
  const P = pairs.slice(0, 8);
  const ids = P.map((p) => p[0]);
  if (!ids.length) return send(res, 200, {players: {}}, 'no-store');
  const lobby = q.code != null;
  const code = typeof q.code === 'string' && CODE.test(q.code) ? q.code : null;
  const tr = typeof q.track === 'string' &&
          Object.prototype.hasOwnProperty.call(AX.TRACKS, q.track) ?
      q.track :
      null;
  const [names, S, keys, W, R] = await Promise.all([
    db('players?select=id,name&id=in.(' + ids.join(',') + ')'),
    standing(ids, {fresh: true}),
    code ? db('players?select=id,secret_hash&id=in.(' + ids.join(',') + ')') :
           null,
    C.wins().catch(() => ({})),
    tr ? Rec.records(tr).catch(() => null) : null,
  ]);
  const name = new Map((names || []).map((p) => [p.id, p.name]));
  const key = new Map((keys || []).map((p) => [p.id, p.secret_hash]));
  const d = Math.floor(api.now() / DAY);
  const players = {};
  for (const [id, pf] of P) {
    if (!name.has(id) || !S[id]) continue;
    players[id] = {
      name: name.get(id),
      badge: S[id].badge,
      tiers: S[id].tiers,
      bests: S[id].bests,
    };
    if (W[id] && W[id].wins >= 1) {
      Object.assign(players[id], {wins: W[id].wins, lastWin: W[id].last});
    }
    const cr = R ? Rec.crownOf(R, id) : null;
    if (cr) players[id].crown = cr;
    if (lobby) {
      const k = key.get(id);
      players[id].proven = !!code && PF.test(pf) && typeof k === 'string' &&
          [d - 1, d, d + 1].some((x) => same(pf, proof(k, code, id, x)));
    }
  }
  send(res, 200, {players}, 'no-store');
});
/**
 * The server's clock for the proof's day; tools/net/ranks.check.js puts in its
 * own.
 * @return {number} Now [ms since the epoch].
 */
api.now = () => Date.now();
