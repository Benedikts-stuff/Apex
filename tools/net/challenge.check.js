/* APEX online: the weekly challenge, WOCHE (2026-12-13). Runs in Node, no browser, no database:
     node tools/net/challenge.check.js        exits with 1 if any test fails
   The server's clock decides the week (js/challenge.js, which api/_lib.js loads). Checked here against a made-up database:
   GET /api/challenge (api/challenge.js): the week as AX.Challenge has it (a test week before 28.12.2026, week 0, KW 53), the week's list
   from apex_challenge_board (each row as on the board, the badge from standing(), wins only on a winner's row), the own place from
   apex_challenge_place (a public id only: anything else is never put in a request), the week before with its winner (only when it had
   3 players or more; his wins at least this one, also when the wins cannot be had), the SQL not run yet and a failing database
   ({ available: false, now, week } and nothing else), the cache headers, GET only, no secret and no player id in any answer.
   And api/_challenge.js C.wins(): no call before week 1 (no week finished), a success kept 10 minutes per week (not in a week's first
   2 minutes, while late runs of the week before can still land), a missing function (404) remembered 10 minutes and said once,
   any other failure said and not kept.
   The made-up database is strict: it answers only the three apex_challenge_ functions (with exactly their parameters), and runs? /
   players? for standing() (select and eq. / in.(..) on the table's columns); anything else throws and fails the case. */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
process.env.APEX_SUPABASE_URL = 'http://db.test'; process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';      // (a database made up here: fetch below)
const lib = require('../../api/_lib.js');
const { AX } = lib;
const LIB_LOADS_IT = !!(AX.Challenge && typeof AX.Challenge.week === 'function');      // (before anything else is required: only api/_lib.js can have loaded it)
const need = (m) => { try { return { api: require(m) }; } catch (e) { return { why: e.message.split('\n')[0] }; } };
const cMod = need('../../api/_challenge.js'), chMod = need('../../api/challenge.js');
const C = () => { assert(cMod.api, 'api/_challenge.js: ' + cMod.why); return cMod.api; };
const api = () => { assert(chMod.api, 'api/challenge.js: ' + chMod.why); return chMod.api; };
const M = AX.Medals;
const ROOT = path.join(__dirname, '..', '..');

// the riders: Anna with a gold on 5 tracks (expert), everyone else without a run (beginner)
const uid = (n) => 'abcdef00-0000-4000-8000-' + String(n).padStart(12, '0');
const NAMES = ['Anna', 'Ben', 'Cleo', 'Dario', 'Ella', 'Fynn', 'Greta', 'Hugo', 'Ida'];
const ID = Object.fromEntries(NAMES.map((n, i) => [n, uid(i + 1)]));
const NOBODY = uid(999);
const PRINT = Object.fromEntries(AX.TRACK_ORDER.filter((id) => AX.TRACKS[id]).map((id) => [id, lib.track(id).hash]));
const RUNS = [];
for (const [tr, bike] of Object.entries({ pass: 'corsa', waldring: 'strada', waldmoto: 'supermoto', capovento: 'tempesta', mesaroja: 'fumo' }))
  RUNS.push({ player_id: ID.Anna, track: tr, track_hash: PRINT[tr], bike, time_ms: Math.round((M.times(bike, tr).g - 0.05) * 1000) });
const BADGE = (name) => (name === 'Anna' ? 'expert' : 'beginner');

/* the week's rows as challenge_runs holds them, in the list's order (the fake numbers them: rank 1.., total all of them);
   row(name, ms, o): pro, the keys, without the LENKHILFE unless it says otherwise */
const row = (name, ms, o) => Object.assign({ player_id: ID[name], name, time_ms: ms, level: 'pro', device: 'keys', steer_assist: false, created_at: '2026-12-14T10:00:00+00:00' }, o);
// a row as api/challenge.js hands it to the game
const out = (r, k, me, o) => Object.assign({ place: k + 1, name: r.name, me: !!me, time: r.time_ms / 1000, level: r.level, device: r.device, steerAssist: r.steer_assist, badge: BADGE(r.name) }, o);

/* the made-up database: WEEKS[index] the rows of a week, WINS what apex_challenge_wins answers, FAIL[name] a status for that function
   ('runs' for standing's request); every call recorded, a request it does not model goes to `wrong` and throws */
let WEEKS = {}, WINS = [], FAIL = {}, calls = [], wrong = [];
const COLS = { runs: ['id', 'player_id', 'track', 'track_hash', 'bike', 'level', 'elec', 'time_ms', 'physics', 'snaps', 'created_at', 'weather', 'device', 'steer_assist'],
  players: ['id', 'name', 'secret_hash', 'created_at'] };
function table(name, q, rows) {
  const cols = COLS[name], no = (kv) => { throw new Error('the made-up database does not model ' + name + '?..' + kv + ' (in ' + q + ')'); };
  let sel = null;
  for (const kv of (q.split('?')[1] || '').split('&')) {
    if (!kv) continue;
    const i = kv.indexOf('='), k = i > 0 ? kv.slice(0, i) : '', v = kv.slice(i + 1);
    if (k === 'select') { sel = v.split(','); if (sel.some((c) => !cols.includes(c))) no(kv); continue; }
    const m = /^(eq|in)\.(.*)$/.exec(v); if (!cols.includes(k) || !m) no(kv);
    const list = m[1] === 'in' ? ((/^\((.*)\)$/.exec(m[2]) || no(kv))[1]).split(',') : [m[2]];
    rows = rows.filter((r) => list.includes(String(r[k])));
  }
  return sel ? rows.map((r) => Object.fromEntries(sel.map((c) => [c, r[c] === undefined ? null : r[c]]))) : rows;
}
const RPC = { apex_challenge_board: ['p_week', 'p_limit'], apex_challenge_place: ['p_week', 'p_player'], apex_challenge_wins: ['p_before'] };
const IS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
global.fetch = async (url, o) => {
  const q = String(url).replace('http://db.test/rest/v1/', ''), body = o && o.body ? JSON.parse(o.body) : null; calls.push({ q, body, method: (o && o.method) || 'GET' });
  const ok = (ans) => ({ ok: true, status: 200, text: async () => JSON.stringify(ans) });
  const fail = (st, what) => ({ ok: false, status: st, text: async () => JSON.stringify(st === 404 ? { code: 'PGRST202', message: 'Could not find the function public.' + what + ' in the schema cache' } : { code: 'XX000', message: 'boom' }) });
  const bad = (why) => { wrong.push(why + ' (' + q + ' ' + JSON.stringify(body) + ')'); throw new Error('the made-up database does not model ' + why); };
  try {
    if (q.startsWith('runs?')) return FAIL.runs ? fail(FAIL.runs, 'runs') : ok(table('runs', q, RUNS));
    if (q.startsWith('players?')) return ok(table('players', q, NAMES.map((n) => ({ id: ID[n], name: n }))));
  } catch (e) { bad(e.message); }
  const f = /^rpc\/(\w+)$/.exec(q), keys = f && RPC[f[1]];
  if (!keys) bad('this request');
  if ((o && o.method) !== 'POST' || !body || JSON.stringify(Object.keys(body).sort()) !== JSON.stringify(keys.slice().sort())) bad('these parameters');
  if (('p_week' in body && !Number.isInteger(body.p_week)) || ('p_limit' in body && !Number.isInteger(body.p_limit)) || ('p_before' in body && !Number.isInteger(body.p_before))
    || ('p_player' in body && !IS_ID.test(body.p_player))) bad('these values');
  if (FAIL[f[1]]) return fail(FAIL[f[1]], f[1]);
  const list = WEEKS[body.p_week] || [];
  if (f[1] === 'apex_challenge_board') return ok(list.slice(0, body.p_limit).map((r, k) => Object.assign({ rank: k + 1, total: list.length }, r)));
  if (f[1] === 'apex_challenge_place') { const k = list.findIndex((r) => r.player_id === body.p_player); return ok(k < 0 ? [] : [{ rank: k + 1, total: list.length, time_ms: list[k].time_ms }]); }
  return ok(WINS);
};
const rpcCalls = (name) => calls.filter((c) => c.q === 'rpc/' + name);
const winsCalls = () => rpcCalls('apex_challenge_wins');

// what the server says in its log while a case runs (kept out of the output; a case looks at it)
let said = [];
for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = (...a) => { said.push(k + ': ' + a.map(String).join(' ')); };
const print = (s) => process.stdout.write(s + '\n');
const ALL_IDS = NAMES.map((n) => ID[n]).concat(NOBODY);
const clean = () => { if (cMod.api) C().reset(); for (const id of ALL_IDS) lib.forget(id); WEEKS = {}; WINS = []; FAIL = {}; calls = []; wrong = []; said = []; };
const ANSWERS = [];      // (every answer of the run: the last case looks for secrets and ids in them)
const resOf = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.text = t; this.out = JSON.parse(t); ANSWERS.push(t); } });
// GET /api/challenge with the server's clock at `at` (an ISO time or ms)
async function ask(at, query, method) {
  C().now = () => (typeof at === 'number' ? at : Date.parse(at));
  const res = resOf(); await api()({ method: method || 'GET', query: query || {}, headers: {} }, res);
  assert.deepStrictEqual(wrong, [], 'a request the made-up database does not model');
  return res;
}
const keys = (o) => Object.keys(o).sort();
const FULL = ['available', 'me', 'now', 'of', 'prev', 'rows', 'week'], OFF = ['available', 'now', 'week'];
const W2 = { start: Date.parse('2027-01-10T23:00:00Z'), end: Date.parse('2027-01-17T23:00:00Z') };      // (week 2: KW 2 of 2027)
const MIN = 60000;

let bad = 0;
const T = {
  'api/_lib.js loads js/challenge.js (AX.Challenge on the server)': async () => {
    assert(LIB_LOADS_IT, 'AX.Challenge is not there after api/_lib.js');
  },
  'a test week: the week, its two rows mapped, of 2, no week before, no wins asked': async () => {
    clean(); WEEKS[-2] = [row('Anna', 83123), row('Ben', 84500, { level: 'easy', device: 'pad', steer_assist: true })];
    const at = '2026-12-14T12:00:00Z', res = await ask(at);
    assert.strictEqual(res.statusCode, 200, res.text); assert.deepStrictEqual(keys(res.out), FULL);
    assert.strictEqual(res.out.available, true); assert.strictEqual(res.out.now, Date.parse(at));
    assert.deepStrictEqual(res.out.week, { index: -2, kw: 51, year: 2026, test: true, start: Date.parse('2026-12-13T23:00:00Z'), end: Date.parse('2026-12-20T23:00:00Z'),
      combo: { track: 'capovento', bike: 'saetta', sky: 'blue' } });
    assert.strictEqual(res.out.prev, null); assert.strictEqual(res.out.me, null); assert.strictEqual(res.out.of, 2);
    assert.deepStrictEqual(res.out.rows, WEEKS[-2].map((r, k) => out(r, k)));
    assert.deepStrictEqual(rpcCalls('apex_challenge_board').map((c) => c.body), [{ p_week: -2, p_limit: 50 }]);
    assert.strictEqual(winsCalls().length, 0, 'apex_challenge_wins asked in a test week'); assert.deepStrictEqual(said, []);
  },
  'week 0: index 0, KW 53, no week before, no wins asked; an empty list is of 0': async () => {
    clean(); const res = await ask('2026-12-28T12:00:00Z');
    assert.strictEqual(res.statusCode, 200, res.text); assert.strictEqual(res.out.available, true);
    assert.deepStrictEqual(res.out.week, { index: 0, kw: 53, year: 2026, test: false, start: Date.parse('2026-12-27T23:00:00Z'), end: Date.parse('2027-01-03T23:00:00Z'),
      combo: { track: 'capovento', bike: 'corsa', sky: 'violet' } });
    assert.strictEqual(res.out.prev, null); assert.deepStrictEqual(res.out.rows, []); assert.strictEqual(res.out.of, 0);
    assert.deepStrictEqual(rpcCalls('apex_challenge_board').map((c) => c.body), [{ p_week: 0, p_limit: 50 }]); assert.strictEqual(winsCalls().length, 0);
  },
  'the winner of the week before: 3 players make one (his wins at least 1), 2 do not, the wins failing changes nothing else': async () => {
    const at = '2027-01-12T12:00:00Z', week1 = [row('Anna', 90000), row('Ben', 91000), row('Cleo', 92000)];
    clean(); WEEKS[1] = week1; WEEKS[2] = [row('Dario', 95000)];
    let res = await ask(at);
    assert.strictEqual(res.statusCode, 200, res.text); assert.strictEqual(res.out.week.index, 2); assert.strictEqual(res.out.week.kw, 2);
    assert.deepStrictEqual(res.out.prev, { index: 1, kw: 1, combo: { track: 'kesselberg', bike: 'duetto', sky: 'blue' }, of: 3, winner: { name: 'Anna', time: 90, badge: 'expert', wins: 1 } });
    assert.deepStrictEqual(rpcCalls('apex_challenge_board').map((c) => c.body).sort((a, b) => a.p_week - b.p_week), [{ p_week: 1, p_limit: 1 }, { p_week: 2, p_limit: 50 }]);
    assert.deepStrictEqual(winsCalls().map((c) => c.body), [{ p_before: 2 }]);
    clean(); WEEKS[1] = week1; WINS = [{ player_id: ID.Anna, wins: 3, last_week: 1 }];
    res = await ask(at); assert.deepStrictEqual(res.out.prev.winner, { name: 'Anna', time: 90, badge: 'expert', wins: 3 });
    clean(); WEEKS[1] = week1.slice(0, 2);
    res = await ask(at); assert.deepStrictEqual(res.out.prev, { index: 1, kw: 1, combo: { track: 'kesselberg', bike: 'duetto', sky: 'blue' }, of: 2, winner: null });
    clean(); WEEKS[1] = week1; FAIL.apex_challenge_wins = 500;
    res = await ask(at);
    assert.strictEqual(res.statusCode, 200, res.text); assert.strictEqual(res.out.available, true);
    assert.deepStrictEqual(res.out.prev.winner, { name: 'Anna', time: 90, badge: 'expert', wins: 1 }); assert.deepStrictEqual(res.out.rows, []);
  },
  'your place: an id with a time this week, one without, and nonsense that never reaches a request': async () => {
    clean(); WEEKS[2] = NAMES.map((n, k) => row(n, 80000 + k * 1070));      // (Dario 4th: 83.21 s)
    const at = '2027-01-12T12:00:00Z';
    let res = await ask(at, { player: ID.Dario });
    assert.deepStrictEqual(res.out.me, { place: 4, of: 9, time: 83.21 }); assert.strictEqual(res.out.of, 9);
    assert.deepStrictEqual(res.out.rows, WEEKS[2].map((r, k) => out(r, k, r.name === 'Dario')));
    assert.deepStrictEqual(rpcCalls('apex_challenge_place').map((c) => c.body), [{ p_week: 2, p_player: ID.Dario }]);
    clean(); WEEKS[2] = [row('Anna', 80000)];
    res = await ask(at, { player: NOBODY }); assert.strictEqual(res.out.me, null); assert.strictEqual(rpcCalls('apex_challenge_place').length, 1);
    assert.deepStrictEqual(res.out.rows.map((r) => r.me), [false]);
    for (const player of ['nonsense', ID.Anna.toUpperCase(), ID.Anna + ',' + ID.Ben, ID.Anna + '&p_week=1']) {
      clean(); WEEKS[2] = [row('Anna', 80000)];
      res = await ask(at, { player });
      assert.strictEqual(res.statusCode, 200, res.text); assert.strictEqual(res.out.me, null, player); assert.deepStrictEqual(res.out.rows.map((r) => r.me), [false], player);
      assert.strictEqual(rpcCalls('apex_challenge_place').length, 0, player);
      assert(!JSON.stringify(calls).includes(player), 'a request with ' + player);
    }
  },
  'wins in rows: only the winner\'s row has wins, no other key added': async () => {
    clean(); WEEKS[2] = [row('Ben', 80000), row('Anna', 81000), row('Cleo', 82000)]; WINS = [{ player_id: ID.Anna, wins: 3, last_week: 1 }];
    const res = await ask('2027-01-12T12:00:00Z');
    assert.deepStrictEqual(res.out.rows, [out(WEEKS[2][0], 0), out(WEEKS[2][1], 1, false, { wins: 3 }), out(WEEKS[2][2], 2)]);
    assert.deepStrictEqual(res.out.rows.map((r) => 'wins' in r), [false, true, false]);
  },
  'the SQL not run yet: { available: false, now, week } and nothing else; the wins\' 404 remembered 10 minutes and said once': async () => {
    clean(); FAIL = { apex_challenge_board: 404, apex_challenge_place: 404, apex_challenge_wins: 404 }; WEEKS[2] = [row('Anna', 80000)];
    const t0 = Date.parse('2027-01-12T12:00:00Z');
    for (const [t, query] of [[t0, {}], [t0 + MIN, { player: ID.Anna }]]) {
      const res = await ask(t, query);
      assert.strictEqual(res.statusCode, 200, res.text); assert.deepStrictEqual(keys(res.out), OFF); assert.strictEqual(res.out.available, false);
      assert.strictEqual(res.out.now, t); assert.strictEqual(res.out.week.index, 2); assert.strictEqual(res.out.week.kw, 2);
    }
    assert.strictEqual(winsCalls().length, 1, winsCalls().length + ' wins calls'); assert.strictEqual(said.length, 1, said.join(' | ')); assert(/warn/.test(said[0]));
    assert.strictEqual(calls.filter((c) => c.q.startsWith('runs?')).length, 0, 'standing asked for an answer that has no rows');
    // 11 minutes on, still not run: asked again, nothing more in the log (once an instance)
    let res = await ask(t0 + 11 * MIN);
    assert.strictEqual(res.out.available, false); assert.strictEqual(winsCalls().length, 2); assert.strictEqual(said.length, 1, said.join(' | '));
    // 22 minutes on, the SQL run meanwhile: asked again, picked up without a deploy, nothing more in the log
    FAIL = {}; WINS = [{ player_id: ID.Anna, wins: 1, last_week: 1 }];
    res = await ask(t0 + 22 * MIN);
    assert.strictEqual(res.out.available, true); assert.strictEqual(winsCalls().length, 3); assert.deepStrictEqual(res.out.rows, [out(WEEKS[2][0], 0, false, { wins: 1 })]);
    assert.strictEqual(said.length, 1, said.join(' | '));
  },
  'a failing database: the list or the own place at 500 gives { available: false, now, week }; the badges at 500 give badge null': async () => {
    const at = '2027-01-12T12:00:00Z';
    for (const f of ['apex_challenge_board', 'apex_challenge_place']) {
      clean(); FAIL[f] = 500; WEEKS[2] = [row('Anna', 80000)];
      const res = await ask(at, { player: ID.Anna });
      assert.strictEqual(res.statusCode, 200, res.text); assert.deepStrictEqual(keys(res.out), OFF, f); assert.strictEqual(res.out.available, false, f);
      assert(said.some((s) => /warn/.test(s)), 'not said in the log (' + f + ')');
    }
    clean(); FAIL.runs = 500; WEEKS[2] = [row('Anna', 80000), row('Ben', 81000), row('Cleo', 82000)]; WEEKS[1] = WEEKS[2];
    const res = await ask(at);
    assert.strictEqual(res.out.available, true); assert.deepStrictEqual(res.out.rows.map((r) => r.badge), [null, null, null]);
    assert.strictEqual(res.out.prev.winner.badge, null); assert.strictEqual(res.out.prev.winner.name, 'Anna');
  },
  'wins kept: 10 minutes per week, not in a week\'s first 2 minutes, a new week asks for one more, a failure is not kept': async () => {
    const t0 = Date.parse('2027-01-12T12:00:00Z');
    clean(); for (const t of [t0, t0 + 9 * MIN]) await ask(t);
    assert.strictEqual(winsCalls().length, 1, 'two asks within 10 minutes');
    await ask(t0 + 11 * MIN); assert.strictEqual(winsCalls().length, 2, 'kept past 10 minutes');
    clean(); for (const t of [W2.start + MIN, W2.start + MIN + 1000]) await ask(t);
    assert.strictEqual(winsCalls().length, 2, 'kept 1 minute into a week');
    await ask(W2.start + 3 * MIN); await ask(W2.start + 4 * MIN); assert.strictEqual(winsCalls().length, 3, 'not kept 3 minutes into a week');
    clean(); await ask(W2.end - 3 * MIN); await ask(W2.end + 5 * MIN); await ask(W2.end + 6 * MIN);
    assert.deepStrictEqual(winsCalls().map((c) => c.body), [{ p_before: 2 }, { p_before: 3 }]);
    clean(); FAIL.apex_challenge_wins = 500; await ask(t0); await ask(t0 + MIN);
    assert.strictEqual(winsCalls().length, 2, 'a failure kept'); assert.strictEqual(said.length, 2, said.join(' | '));
    clean(); C().now = () => t0; assert.deepStrictEqual(await C().wins(), {}); WINS = [{ player_id: ID.Ben, wins: 2, last_week: 1 }];
    C().reset(); assert.deepStrictEqual(await C().wins(), { [ID.Ben]: { wins: 2, last: 1 } }, 'reset() keeps nothing');
    C().now = () => Date.parse('2027-01-01T12:00:00Z'); C().reset(); calls = [];
    assert.deepStrictEqual(await C().wins(), {}); assert.strictEqual(winsCalls().length, 0, 'asked in week 0');
  },
  'C.current() is the week of C.now(); C.missing() knows a 404 from the database': async () => {
    C().now = () => Date.parse('2027-02-01T12:00:00Z'); assert.deepStrictEqual(C().current(), AX.Challenge.week(Date.parse('2027-02-01T12:00:00Z')));
    assert.strictEqual(C().current().index, 5);
    assert.strictEqual(C().missing(new Error('database 404: {"code":"PGRST202"}')), true);
    assert.strictEqual(C().missing(new Error('database 500: boom')), false); assert.strictEqual(C().missing(new Error('no database configured')), false);
  },
  'headers, method, secrets: no-store with player, public without; POST 405; no secret and no player id in any answer': async () => {
    clean(); WEEKS[2] = NAMES.map((n, k) => row(n, 80000 + k * 1000)); WEEKS[1] = WEEKS[2]; WINS = [{ player_id: ID.Anna, wins: 2, last_week: 1 }];
    const at = '2027-01-12T12:00:00Z';
    assert.strictEqual((await ask(at, { player: ID.Cleo })).headers['Cache-Control'], 'no-store');
    assert.strictEqual((await ask(at, {})).headers['Cache-Control'], 'public, s-maxage=10');
    FAIL.apex_challenge_board = 404;
    assert.strictEqual((await ask(at, { player: ID.Cleo })).headers['Cache-Control'], 'no-store');
    assert.strictEqual((await ask(at, {})).headers['Cache-Control'], 'public, s-maxage=10');
    FAIL = {};
    for (const m of ['POST', 'PUT', 'DELETE']) { const r = await ask(at, { player: ID.Cleo }, m); assert.strictEqual(r.statusCode, 405, m); }
    const text = ANSWERS.join('\n');
    assert(ANSWERS.length > 30, ANSWERS.length + ' answers');
    assert(!/secret/i.test(text), 'the word secret in an answer'); assert(!/player_id/.test(text), 'player_id in an answer');
    for (const id of ALL_IDS) assert(!text.includes(id) && !text.includes(id.toUpperCase()), 'a player id in an answer');
  },
  'vercel.json makes it a function with the road files (8 in all); the lobby test server answers it 503': async () => {
    const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    assert.deepStrictEqual(v.functions['api/challenge.js'], { includeFiles: 'tracks/*.road.js' }); assert.strictEqual(Object.keys(v.functions).length, 8);
    const py = fs.readFileSync(path.join(ROOT, 'tools', 'lobbyserve.py'), 'utf8');
    assert(/if p == '\/api\/challenge': return self\.j\(503,/.test(py), 'tools/lobbyserve.py has no 503 for /api/challenge');
  }
};
(async () => {
  for (const [n, f] of Object.entries(T)) { try { await f(); print('ok   ' + n); } catch (e) { bad++; print('FAIL ' + n + ': ' + e.message); } }
  print(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
