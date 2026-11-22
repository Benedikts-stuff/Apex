/* POST /api/player { name }                       -> a new player: { id, secret, name } (the browser keeps id and secret)
   POST /api/player { name, player: { id, secret } } -> the same player, renamed */
'use strict';
const crypto = require('crypto');
const { route, send, db, sha, player, cleanName } = require('./_lib.js');
module.exports = route(['POST'], async (req, res, body) => {
  const name = cleanName(body.name);
  if (body.player) {
    const p = await player(body.player);
    await db('players?id=eq.' + p.id, { method: 'PATCH', body: { name } });
    return send(res, 200, { id: p.id, name });
  }
  const id = crypto.randomUUID(), secret = crypto.randomBytes(24).toString('hex');
  await db('players', { method: 'POST', body: { id, name, secret_hash: sha(secret) }, prefer: 'return=minimal' });
  send(res, 200, { id, secret, name });
});
