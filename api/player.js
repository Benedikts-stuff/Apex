/**
 * @fileoverview POST /api/player: a new player, a rename, or a deletion.
 *
 *     {name}                            -> a new player: {id, secret, name}
 *                                          (the browser keeps id and secret)
 *     {name, player: {id, secret}}      -> the same player, renamed
 *     {player: {id, secret}, delete: true}
 *                                       -> the player deleted
 *
 * Deleting (SPIELER LÖSCHEN, the settings page) answers {deleted: true}, or
 * {deleted: false} when there is no such player (deleted already, on another
 * device). The players row goes; the database takes his runs, their tapes (the
 * ghosts) and his weekly rides with it (supabase/schema.sql: on delete
 * cascade), so his weekly wins are counted without him. His rate-limit rows
 * (hits 'name:<id>', 'run:<id>') go as well, and this worker forgets what it
 * kept of him (his standing, the record crowns, the weekly wins). The other
 * workers' copies run out within their 60 s, 10 s and 10 min and meanwhile
 * show nothing of him: no answer names an id without its players row. A wrong
 * secret: 401, nothing deleted.
 */
'use strict';
const crypto = require('crypto');
const {
  route,
  send,
  db,
  sha,
  UUID,
  httpErr,
  player,
  cleanName,
  limit,
  ipKey,
  forget,
} = require('./_lib.js');
const Rec = require('./_records.js');
const C = require('./_challenge.js');
async function remove(res, p) {
  if (!p || typeof p.id !== 'string' || !UUID.test(p.id) ||
      typeof p.secret !== 'string' || p.secret.length < 20) {
    throw httpErr(401, 'player');
  }
  const rows = await db('players?select=id,secret_hash&id=eq.' + p.id);
  if (!rows || !rows.length) return send(res, 200, {deleted: false});
  const h = sha(p.secret);
  if (rows[0].secret_hash !== h) throw httpErr(401, 'player');
  await db(
      'players?id=eq.' + p.id + '&secret_hash=eq.' + h,
      {method: 'DELETE', prefer: 'return=minimal'});
  try {
    await db(
        'hits?key=in.(' +
            ['name:', 'run:'].map((k) => '%22' + k + p.id + '%22').join(',') +
            ')',
        {method: 'DELETE', prefer: 'return=minimal'});
  } catch (e) {
    console.warn(
        'player deleted, his rate-limit rows not (' + e.message +
        '): they run out within the hour');
  }
  forget(p.id);
  Rec.forget();
  C.forgetWins();
  send(res, 200, {deleted: true});
}
/**
 * Handles POST /api/player (see the file overview).
 * @param {!Object} req The request.
 * @param {!Object} res The response.
 * @return {!Promise<void>}
 */
module.exports = route(['POST'], async (req, res, body) => {
  if (body.delete === true) return remove(res, body.player);
  const name = cleanName(body.name);
  if (body.player) {
    const p = await player(body.player);
    // Renamed now and then, not every second.
    await limit('name:' + p.id, 3600, 10);
    await db('players?id=eq.' + p.id, {method: 'PATCH', body: {name}});
    return send(res, 200, {id: p.id, name});
  }
  // A few new players an hour from one address (a household, a LAN party),
  // not hundreds.
  await limit('new:' + ipKey(req), 3600, 6);
  const id = crypto.randomUUID();
  const secret = crypto.randomBytes(24).toString('hex');
  await db('players', {
    method: 'POST',
    body: {id, name, secret_hash: sha(secret)},
    prefer: 'return=minimal',
  });
  send(res, 200, {id, secret, name});
});
