/* GET /api/config - what the browser may know: the Supabase address and its public (publishable) key, for the lobbies' realtime channels */
'use strict';
const { route, send, env, SB_URL } = require('./_lib.js');
module.exports = route(['GET'], async (req, res) => {
  send(res, 200, { url: SB_URL || null, key: env('SUPABASE_PUBLISHABLE_KEY') || env('SUPABASE_ANON_KEY') || null }, 'public, max-age=300');
});
