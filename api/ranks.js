/* GET /api/ranks?ids=<id>,<id>,.. - the ranks (Design G) of a few players, for the emblem beside a name: one's own (the menu, the
   results) or the riders in a lobby. { players: { <id>: { name, badge, tiers, bests } } }: badge 'beginner' | 'intermediate' | 'expert'
   | 'alien', tiers { track: 'a'|'g'|'s'|'b' }, bests { track: { bike: s } } - from the verified runs on the tracks as they are now
   (api/_lib.js standing), always asked for afresh. The name is the one on the server: a lobby shows the emblem only where it is the
   name the rider goes by there (an id alone proves nothing). Public ids only, never a secret. Anything that is not an id is left out,
   8 ids at the most (the first 8), an id without a player is left out of the answer; none left: { players: {} }. */
'use strict';
const { route, send, db, UUID, standing } = require('./_lib.js');
module.exports = route(['GET'], async (req, res) => {
  const ids = [...new Set(String((req.query || {}).ids || '').split(',').map((s) => s.trim()).filter((s) => UUID.test(s)))].slice(0, 8);
  if (!ids.length) return send(res, 200, { players: {} }, 'no-store');
  const [names, S] = await Promise.all([db('players?select=id,name&id=in.(' + ids.join(',') + ')'), standing(ids, { fresh: true })]);
  const name = new Map((names || []).map((p) => [p.id, p.name])), players = {};
  for (const id of ids) if (name.has(id) && S[id]) players[id] = { name: name.get(id), badge: S[id].badge, tiers: S[id].tiers, bests: S[id].bests };
  send(res, 200, { players }, 'no-store');
});
