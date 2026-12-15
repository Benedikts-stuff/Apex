/**
 * @fileoverview APEX online: a made-up Supabase (PostgREST) over HTTP, for the
 * checks of SPIELER LÖSCHEN (tools/net/delete.check.js,
 * tools/ui/delete_player.check.mjs).
 *
 * The tables the online part keeps a player in (players, runs, tapes,
 * challenge_runs, hits) as plain arrays; GET / POST / PATCH / DELETE with eq.,
 * neq. and in.(..) filters (quoted values too), select ignored. Deleting
 * players does what supabase/schema.sql's 'on delete cascade' does: his runs
 * go, their tapes, his challenge_runs (delete.check.js reads the schema and
 * holds it to that). rpc/apex_hit counts into hits, rpc/apex_challenge_wins
 * answers [], any other rpc 404 (the SQL not run: the routes say so and go
 * on). Every call is in calls ({method, table, q, body}). The API key must be
 * 'sb_test'.
 *
 *     const sb = await require('./fakesb.js').start();
 *     ... sb.url, sb.T (the tables), sb.calls, sb.stop()
 */
'use strict';
const http = require('http');
/**
 * Starts the fake on a free port of 127.0.0.1, with empty tables.
 * @return {!Promise<{url: string, T: !Object<string, !Array<!Object>>,
 *     calls: !Array<!Object>, stop: function()}>} The base URL, the tables,
 *     the calls made so far, and stop() to close the server.
 */
function start() {
  const T = {players: [], runs: [], tapes: [], challenge_runs: [], hits: []};
  const calls = [];
  // A filter value, without its double quotes.
  const val = (v) => (
      v.length > 1 && v[0] === '"' && v[v.length - 1] === '"' ? v.slice(1, -1) :
                                                                v);
  // The query's filters as row tests (select, order, limit, offset ignored).
  const filters = (q) =>
      q.split('&')
          .filter(Boolean)
          .map((kv) => {
            const i = kv.indexOf('=');
            return [kv.slice(0, i), decodeURIComponent(kv.slice(i + 1))];
          })
          .filter(([k]) => !['select', 'order', 'limit', 'offset'].includes(k))
          .map(([k, v]) => {
            if (v.startsWith('eq.')) {
              return (r) => String(r[k]) === val(v.slice(3));
            }
            if (v.startsWith('neq.')) {
              return (r) => String(r[k]) !== val(v.slice(4));
            }
            if (v.startsWith('in.(') && v.endsWith(')')) {
              const s = new Set(v.slice(4, -1).split(',').map(val));
              return (r) => s.has(String(r[k]));
            }
            throw new Error('fakesb: no such filter ' + k + '=' + v);
          });
  // 'on delete cascade' for deleted players: their runs, those runs' tapes,
  // their challenge_runs.
  const cascade = (gone) => {
    const ids = new Set(gone.map((p) => p.id));
    const runs = T.runs.filter((r) => ids.has(r.player_id));
    const runIds = new Set(runs.map((r) => String(r.id)));
    T.runs = T.runs.filter((r) => !ids.has(r.player_id));
    T.tapes = T.tapes.filter((t) => !runIds.has(String(t.run_id)));
    T.challenge_runs = T.challenge_runs.filter((c) => !ids.has(c.player_id));
  };
  const srv = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      const out = (st, o) => {
        res.writeHead(st, {'Content-Type': 'application/json'});
        res.end(o === undefined ? '' : JSON.stringify(o));
      };
      try {
        if (req.headers.apikey !== 'sb_test') return out(401, {});
        const u = req.url.replace(/^\/rest\/v1\//, '');
        const qi = u.indexOf('?');
        const table = qi < 0 ? u : u.slice(0, qi);
        const q = qi < 0 ? '' : u.slice(qi + 1);
        const body = b ? JSON.parse(b) : null;
        calls.push({method: req.method, table, q, body});
        if (table === 'rpc/apex_hit') {
          T.hits.push({key: body.p_key, at: Date.now()});
          return out(200, true);
        }
        if (table === 'rpc/apex_challenge_wins') return out(200, []);
        if (table.startsWith('rpc/')) return out(404, {message: 'no function'});
        if (!T[table]) return out(404, {message: 'no table ' + table});
        const fs = filters(q);
        const hit = (r) => fs.every((f) => f(r));
        if (req.method === 'GET') return out(200, T[table].filter(hit));
        if (req.method === 'POST') {
          T[table].push(...[].concat(body));
          return out(201);
        }
        if (req.method === 'PATCH') {
          T[table].filter(hit).forEach((r) => Object.assign(r, body));
          return out(204);
        }
        if (req.method === 'DELETE') {
          // As PostgREST with its safe defaults.
          if (!fs.length) {
            return out(400, {message: 'DELETE requires a WHERE clause'});
          }
          const gone = T[table].filter(hit);
          T[table] = T[table].filter((r) => !hit(r));
          if (table === 'players') cascade(gone);
          return out(204);
        }
        out(405, {});
      } catch (e) {
        out(400, {message: e.message});
      }
    });
  });
  return new Promise(
      (ok) => srv.listen(
          0, '127.0.0.1', () => ok({
                            url: 'http://127.0.0.1:' + srv.address().port,
                            T,
                            calls,
                            stop: () => srv.close(),
                          })));
}
module.exports = {start};
