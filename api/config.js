/**
 * @fileoverview GET /api/config: what the browser may know.
 *
 * The Supabase address and its public (publishable) key, for the lobbies'
 * realtime channels, and the physics the server rides tapes with (asked before
 * a time trial: no-store, so it is the live one after an update).
 */
'use strict';
const {route, send, env, SB_URL, PHYSICS} = require('./_lib.js');
/**
 * Handles GET /api/config: answers {url, key, physics}.
 * @param {!Object} req The request.
 * @param {!Object} res The response.
 * @return {!Promise<void>}
 */
module.exports = route(['GET'], async (req, res) => {
  // physics: the fingerprint of the physics this server rides tapes with; a
  // page with other physics (loaded before an update) reloads.
  send(
      res, 200, {
        url: SB_URL || null,
        key:
            env('SUPABASE_PUBLISHABLE_KEY') || env('SUPABASE_ANON_KEY') || null,
        physics: PHYSICS,
      },
      'no-store');
});
