/**
 * @fileoverview Check of SPIELER LÖSCHEN, a player deleting himself:
 * POST /api/player { player: { id, secret }, delete: true }.
 *
 * Runs in Node, no browser, no real database; exits with 1 if any test fails:
 *
 *     node tools/net/delete.check.js
 *
 * What it proves:
 * - The schema: every table that points at a player (or at a run) goes with
 *   him (on delete cascade), in supabase/schema.sql and every supabase/*.sql.
 *   So deleting the players row takes his runs, their tapes (the ghosts) and
 *   his weekly rides. No other table holds his id but hits (the rate limits,
 *   by key).
 * - End to end through server/server.js (its workers, as on the root server)
 *   against a made-up Supabase (tools/net/fakesb.js, which cascades as the
 *   schema says): a wrong secret, a malformed player or delete not true
 *   deletes nothing. The right secret deletes his row, runs, tapes, weekly
 *   rides and his rate-limit rows ('name:<id>', 'run:<id>'), nobody else's.
 *   Again: { deleted: false }. A rename after it: 401. /api/ranks no longer
 *   answers him. Neither secret is in the server's log.
 * - In-process: the worker that deleted him forgets what it kept
 *   (api/_lib.js standing, api/_records.js crowns, api/_challenge.js wins).
 * - js/game.js has the German and English words.
 */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const {spawn} = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const FakeSB = require('./fakesb.js');

let bad = 0;
// Runs one named test, prints ok / FAIL and counts the failures in bad.
const t = async (name, fn) => {
  try {
    await fn();
    console.log('ok   ' + name);
  } catch (e) {
    bad++;
    console.log(
        'FAIL ' + name + '\n     ' +
        String(e && e.message).split('\n').join('\n     '));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// One HTTP request to the local server; resolves to { status, j } (j: the
// parsed JSON body, or null).
const ask = (port, method, p, body) => new Promise((ok, no) => {
  const b = body != null ? JSON.stringify(body) : null;
  const r = http.request(
      {
        host: '127.0.0.1',
        port,
        path: p,
        method,
        headers: b ? {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(b),
        } :
                     {},
      },
      (res) => {
        let s = '';
        res.on('data', (c) => (s += c));
        res.on('end', () => {
          let j = null;
          try {
            j = JSON.parse(s);
          } catch (e) { /* not json */
          }
          ok({status: res.statusCode, j});
        });
      });
  r.on('error', no);
  if (b) r.write(b);
  r.end();
});

(async () => {
  await t(
      'the schema: every reference to a player or a run is on delete cascade; only players, runs, tapes, challenge_runs and hits keep a player',
      async () => {
        const files = fs.readdirSync(path.join(ROOT, 'supabase'))
                          .filter((f) => f.endsWith('.sql'));
        let refs = 0;
        for (const f of files) {
          const sql = fs.readFileSync(path.join(ROOT, 'supabase', f), 'utf8')
                          .replace(/--[^\n]*/g, '');
          for (const m of sql.matchAll(
                   /references\s+public\.(\w+)\s*\(\s*id\s*\)([^,\n]*)/gi)) {
            refs++;
            assert.match(
                m[2], /on delete cascade/i,
                f + ': references ' + m[1] + ' without on delete cascade');
          }
          for (const m of sql.matchAll(
                   /create table if not exists public\.(\w+)/gi)) {
            assert.ok(
                ['players', 'runs', 'tapes', 'challenge_runs', 'hits'].includes(
                    m[1]),
                f + ': a table this check does not know: ' + m[1] +
                    ' - does it keep a player? then api/player.js deletes it too');
          }
        }
        assert.ok(refs >= 3, 'the references found: ' + refs);
      });

  const sb = await FakeSB.start();
  const port = 8900 + Math.floor(Math.random() * 90);
  let log = '';
  const srv = spawn(process.execPath, [path.join(ROOT, 'server/server.js')], {
    env: Object.assign({}, process.env, {
      APEX_PORT: String(port),
      APEX_SUPABASE_URL: sb.url,
      APEX_SUPABASE_SECRET_KEY: 'sb_test',
      APEX_API_WORKERS: '2',
      APEX_RUN_WORKERS: '1',
    }),
  });
  srv.stdout.on('data', (c) => (log += c));
  srv.stderr.on('data', (c) => (log += c));
  try {
    let up = false;
    for (let k = 0; k < 120 && !up; k++) {
      await sleep(250);
      try {
        up = (await ask(port, 'GET', '/api/config')).status === 200;
      } catch (e) { /* starting */
      }
    }
    assert.ok(up, 'server/server.js did not start:\n' + log);
    const A = (await ask(port, 'POST', '/api/player', {name: 'Delia'})).j;
    const B = (await ask(port, 'POST', '/api/player', {name: 'Bruno'})).j;
    const pa = {id: A.id, secret: A.secret};
    await t('two new players, one renamed', async () => {
      assert.ok(
          A && A.secret && B && B.secret,
          JSON.stringify([A && A.id, B && B.id]));
      const r =
          await ask(port, 'POST', '/api/player', {name: 'Delia2', player: pa});
      assert.strictEqual(r.status, 200);
      assert.strictEqual(sb.T.players.length, 2);
    });
    // Their online data: runs (each with a tape), a weekly ride, rate-limit
    // rows.
    let rid = 1;
    for (const p of [A, B]) {
      for (const track of ['pass', 'waldring']) {
        const id = rid++;
        sb.T.runs.push(
            {id, player_id: p.id, track, bike: 'corsa', time_ms: 90000 + id});
        sb.T.tapes.push({run_id: id, data: '{}'});
      }
    }
    for (const p of [A, B]) {
      sb.T.challenge_runs.push({week: 0, player_id: p.id, time_ms: 95000});
    }
    sb.T.hits.push(
        {key: 'run:' + A.id}, {key: 'run:' + B.id}, {key: 'name:' + B.id},
        {key: 'new:someaddresshash'});
    // How many rows of each kind still belong to the player id.
    const count = (id) => ({
      players: sb.T.players.filter((p) => p.id === id).length,
      runs: sb.T.runs.filter((r) => r.player_id === id).length,
      tapes: sb.T.tapes
                 .filter(
                     (x) => sb.T.runs.some(
                         (r) => r.id === x.run_id && r.player_id === id))
                 .length,
      week: sb.T.challenge_runs.filter((c) => c.player_id === id).length,
      hits: sb.T.hits.filter((h) => h.key.endsWith(':' + id)).length,
    });
    const before = {
      a: count(A.id),
      b: count(B.id),
      tapes: sb.T.tapes.length,
      hits: sb.T.hits.length,
    };
    await t(
        'seeded: each has his row, 2 runs with tapes, a weekly ride; A has run: and name: limits',
        async () => {
          assert.deepStrictEqual(
              before.a, {players: 1, runs: 2, tapes: 2, week: 1, hits: 2});
          assert.deepStrictEqual(
              before.b, {players: 1, runs: 2, tapes: 2, week: 1, hits: 2});
        });
    await t(
        'nothing deleted: a wrong secret (401), a malformed player (401), delete not true (no delete)',
        async () => {
          const tries = [
            [{player: {id: A.id, secret: B.secret}, delete: true}, 401],
            [{player: {id: A.id, secret: 'short'}, delete: true}, 401],
            [{player: {id: 'not-an-id', secret: A.secret}, delete: true}, 401],
            [{player: {id: A.id + ')', secret: A.secret}, delete: true}, 401],
            [{delete: true}, 401],
            [{player: pa, delete: 'true'}, 400],
            [{player: pa, delete: 1}, 400],
          ];
          for (const [body, st] of tries) {
            assert.strictEqual(
                (await ask(port, 'POST', '/api/player', body)).status, st,
                JSON.stringify(Object.assign({}, body, {
                  player: body.player && {
                    id: body.player.id,
                  },
                })));
          }
          assert.deepStrictEqual(count(A.id), before.a);
          assert.deepStrictEqual(count(B.id), before.b);
          assert.ok(
              !sb.calls.some((c) => c.method === 'DELETE'),
              'a DELETE was sent');
        });
    await t(
        'the right secret: { deleted: true }; his row, runs, tapes, weekly ride and limits gone; nobody else\'s',
        async () => {
          const r = await ask(
              port, 'POST', '/api/player', {player: pa, delete: true});
          assert.strictEqual(r.status, 200);
          assert.deepStrictEqual(r.j, {deleted: true});
          assert.deepStrictEqual(
              count(A.id), {players: 0, runs: 0, tapes: 0, week: 0, hits: 0});
          assert.deepStrictEqual(count(B.id), before.b);
          assert.strictEqual(sb.T.tapes.length, before.tapes - 2);
          assert.ok(
              sb.T.hits.some((h) => h.key === 'new:someaddresshash'),
              'an address\'s limit went too');
          const del = sb.calls.filter(
              (c) => c.method === 'DELETE' && c.table === 'players');
          assert.strictEqual(del.length, 1);
          assert.ok(
              del[0].q.includes('id=eq.' + A.id) &&
                  del[0].q.includes('secret_hash=eq.'),
              del[0].q);
        });
    await t(
        'again: { deleted: false } (gone already, another device); a rename now: 401; /api/ranks has him no more',
        async () => {
          const r = await ask(
              port, 'POST', '/api/player', {player: pa, delete: true});
          assert.strictEqual(r.status, 200);
          assert.deepStrictEqual(r.j, {deleted: false});
          assert.strictEqual(
              (await ask(
                   port, 'POST', '/api/player', {name: 'Back', player: pa}))
                  .status,
              401);
          const k =
              await ask(port, 'GET', '/api/ranks?ids=' + A.id + ',' + B.id);
          assert.strictEqual(k.status, 200);
          assert.ok(
              !(A.id in k.j.players) && (B.id in k.j.players),
              JSON.stringify(Object.keys(k.j.players)));
        });
    await t('no secret in the server\'s log', async () => {
      await sleep(200);
      assert.ok(
          !log.includes(A.secret) && !log.includes(B.secret) &&
              !log.includes(require('crypto')
                                .createHash('sha256')
                                .update(A.secret)
                                .digest('hex')),
          'a secret (or its hash) is in the log');
    });
  } finally {
    srv.kill('SIGKILL');
  }

  // In-process: what this worker kept of him goes.
  process.env.APEX_SUPABASE_URL = sb.url;
  process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';
  const lib = require('../../api/_lib.js');
  const Rec = require('../../api/_records.js');
  const C = require('../../api/_challenge.js');
  const playerApi = require('../../api/player.js');
  // A week with weeks before it, past its first 2 minutes: the wins are kept.
  const w = lib.AX.Challenge.week(Date.now() + 21 * 86400000);
  C.now = () => w.start + 3600000;
  // Calls the api/player.js handler directly, in this process.
  const call = (body) => new Promise((ok) => {
    const res = {
      statusCode: 0,
      setHeader() {},
      end(s) {
        ok({status: res.statusCode, j: JSON.parse(s)});
      },
    };
    playerApi(
        {
          method: 'POST',
          headers: {},
          body,
          socket: {remoteAddress: '127.0.0.1'},
        },
        res);
  });
  await t(
      'the worker that deleted him forgets his standing, the record crowns and the weekly wins',
      async () => {
        const D = {
          id: 'dddddddd-0000-4000-8000-000000000001',
          secret: 'd'.repeat(48),
        };
        sb.T.players.push(
            {id: D.id, name: 'Dora', secret_hash: lib.sha(D.secret)});
        sb.T.runs.push({
          id: 99,
          player_id: D.id,
          track: 'pass',
          track_hash: lib.track('pass').hash,
          bike: 'corsa',
          time_ms: 80000,
          weather: 'dry',
        });
        const n = (pred) => sb.calls.filter(pred).length;
        const runsAsk = () =>
            n((c) => c.table === 'runs' && c.q.includes(D.id));
        const recAsk = () =>
            n((c) => c.table === 'runs' && c.q.includes('order=time_ms'));
        const winAsk = () => n((c) => c.table === 'rpc/apex_challenge_wins');
        await lib.standing([D.id]);
        await Rec.records('pass');
        await C.wins();
        const k0 = [runsAsk(), recAsk(), winAsk()];
        await lib.standing([D.id]);
        await Rec.records('pass');
        await C.wins();
        assert.deepStrictEqual(
            [runsAsk(), recAsk(), winAsk()], k0, 'kept: not asked again');
        const r = await call({player: D, delete: true});
        assert.deepStrictEqual([r.status, r.j], [200, {deleted: true}]);
        await lib.standing([D.id]);
        await Rec.records('pass');
        await C.wins();
        assert.deepStrictEqual(
            [runsAsk(), recAsk(), winAsk()], [k0[0] + 1, k0[1] + 2, k0[2] + 1],
            'asked again after the delete');
      });
  sb.stop();

  await t(
      'js/game.js: SPIELER LÖSCHEN in German and English, the item only with a name and no lobby',
      async () => {
        const g = fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8');
        for (const k
                 of ['delItem', 'delKick', 'delAsk', 'delWhy', 'delDone',
                     'delErr']) {
          assert.ok(
              new RegExp('STR\\.de,\\s*\\{[^}]*\\b' + k + ':\\s*\'').test(g) &&
                  new RegExp('STR\\.en,\\s*\\{[^}]*\\b' + k + ':\\s*\'')
                      .test(g),
              k);
        }
        assert.match(
            g,
            // (whitespace-tolerant: the code's layout is clang-format's)
            /O\.up\s*&&\s*O\.hasName\(\)\s*&&\s*\(LB\(\)\.status === 'off' \|\|\s*LB\(\)\.status === 'error'\)\s*\?\s*\[\{\s*id: 'delete'/);
        assert.match(
            fs.readFileSync(path.join(ROOT, 'js/online.js'), 'utf8'),
            /delete: true/);
      });

  console.log(bad ? bad + ' failed' : 'all passed');
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
