/**
 * @fileoverview GET /api/time: the server's clock in ms, so the start lights
 * of a lobby go out for everyone at the same moment.
 */
'use strict';
/**
 * Answers {t: the server's Date.now() [ms]}, never cached.
 * @param {!Object} req The request (unused).
 * @param {!Object} res The response.
 */
module.exports = (req, res) => {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({t: Date.now()}));
};
