/* POST /api/player { name }                       -> a new player: { id, secret, name } (the browser keeps id and secret)
   POST /api/player { name, player: { id, secret } } -> the same player, renamed */
'use strict';
const crypto = require('crypto');
const { route, send, db, sha, player, cleanName, limit, ipKey } = require('./_lib.js');
module.exports = route(['POST'], async (req, res, body) => {
  const name = cleanName(body.name);
  if (body.player) {
    const p = await player(body.player);
    await limit('name:' + p.id, 3600, 10);      // renamed now and then, not every second
    await db('players?id=eq.' + p.id, { method: 'PATCH', body: { name } });
    return send(res, 200, { id: p.id, name });
  }
  await limit('new:' + ipKey(req), 3600, 6);      // a few new players an hour from one address (a household, a LAN party), not hundreds
  const id = crypto.randomUUID(), secret = crypto.randomBytes(24).toString('hex');
  await db('players', { method: 'POST', body: { id, name, secret_hash: sha(secret) }, prefer: 'return=minimal' });
  send(res, 200, { id, secret, name });
});
