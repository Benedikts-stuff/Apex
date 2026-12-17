/**
 * @fileoverview Checks the weekly challenge (WOCHE) of APEX online.
 *
 * Runs in Node, no browser, no database; exits with 1 if any test fails:
 *
 *     node tools/net/challenge.check.js
 *
 * The server's clock decides the week (js/challenge.js, which api/_lib.js
 * loads). Checked here against a made-up database:
 *
 * GET /api/challenge (api/challenge.js): the week as AX.Challenge has it (a
 * test week before 14.12.2026, week 0, KW 51); the week's list from
 * apex_challenge_board (each row as on the board, the badge from standing(),
 * wins only on a winner's row); the own place from apex_challenge_place (a
 * public id only: anything else is never put in a request); the week before
 * with its winner (only when it had 3 players or more; his wins at least this
 * one, also when the wins cannot be had); the SQL not run yet and a failing
 * database ({available: false, now, week} and nothing else); the cache
 * headers; GET only; no secret and no player id in any answer.
 *
 * api/_challenge.js C.wins(): no call before week 1 (no week finished). A
 * success is kept 10 minutes per week, but not in a week's first 2 minutes,
 * while late runs of the week before can still land. A missing function (404)
 * is remembered 10 minutes and said once. Any other failure is said and not
 * kept: it answers the last count kept for the same weeks (stale but right),
 * none only without one.
 *
 * POST /api/run with week (api/_challenge.js C.submit), on tapes the AI rides
 * here: a WOCHE ride of the server's week on its track, bike and weather goes
 * into the week (apex_challenge_submit, with what apex_submit gets), also a
 * circuit lap that is no best. Else it says why not:
 * - 'late': another week.
 * - 'combo': not the week's track, bike and weather.
 * - 'copy': its inputs, as the server rides them, are those of one of the
 *   nearest stored runs within 1 s, his own from before the week. Another
 *   rider's is refused for the board as well, {ok: false, reason: 'copy'},
 *   before the week is asked (api/_copy.js, tools/net/copy.check.js). Still a
 *   copy when the start snap, st or the flags differ, inputs are pushed past
 *   the clamp, or there are more or other steps after the finish line, which
 *   the server never rides; on the keys with LENKHILFE also when the steer
 *   keys are scaled, as only their direction is ridden. Not a copy: another
 *   ride of the same ms, or another keyed one.
 * - 'off': the SQL not run.
 * - 'error'.
 * The run is answered and kept as ever. Without an integer week the answer is
 * the usual 9 keys and nothing of the week is asked.
 *
 * The wins on /api/board rows (wins) and /api/ranks players (wins, lastWin):
 * only a winner's, and nothing else changed when they cannot be had.
 *
 * The made-up database is strict: it answers only the functions the server
 * calls (with exactly their parameters; apex_submit and apex_challenge_submit
 * keep what they get, as the SQL does), and runs? / players? / tapes? with
 * select, eq. / neq. / in.(..) on the table's columns, gte. / lte. / lt. on a
 * number or an ISO time, or=(..), order on a number column and limit (without
 * an order the rows come as they were put in); anything else throws and fails
 * the case.
 */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
// A database made up here (fetch below); the chain signs with this key too.
process.env.APEX_SUPABASE_URL = 'http://db.test';
process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';
const lib = require('../../api/_lib.js');
const {AX} = lib;
// Read before anything else is required: only api/_lib.js can have loaded it.
const LIB_LOADS_IT =
    !!(AX.Challenge && typeof AX.Challenge.week === 'function');
// Requires a module, or keeps why it cannot (the case using it fails).
const need = (m) => {
  try {
    return {api: require(m)};
  } catch (e) {
    return {why: e.message.split('\n')[0]};
  }
};
const cMod = need('../../api/_challenge.js');
const chMod = need('../../api/challenge.js');
const runMod = need('../../api/run.js');
const boardMod = need('../../api/board.js');
const ranksMod = need('../../api/ranks.js');
const C = () => {
  assert(cMod.api, 'api/_challenge.js: ' + cMod.why);
  return cMod.api;
};
const api = () => {
  assert(chMod.api, 'api/challenge.js: ' + chMod.why);
  return chMod.api;
};
const mod = (m, name) => {
  assert(m.api, name + ': ' + m.why);
  return m.api;
};
// The server does not need the AI; the recordings here do.
require('../../js/ai.js');
const M = AX.Medals;
const ROOT = path.join(__dirname, '..', '..');

// The riders: Anna with a gold on 5 tracks (expert), everyone else without a
// run (beginner).
const uid = (n) => 'abcdef00-0000-4000-8000-' + String(n).padStart(12, '0');
const NAMES =
    ['Anna', 'Ben', 'Cleo', 'Dario', 'Ella', 'Fynn', 'Greta', 'Hugo', 'Ida'];
const ID = Object.fromEntries(NAMES.map((n, i) => [n, uid(i + 1)]));
const NOBODY = uid(999);
// Each rider's secret, as his browser keeps it; the made-up players table
// holds its hash.
const SECRET = (id) => 'a-secret-of-twenty-chars-' + id;
const PRINT = Object.fromEntries(AX.TRACK_ORDER.filter((id) => AX.TRACKS[id])
                                     .map((id) => [id, lib.track(id).hash]));
const RUNS = [];
for (const [tr, bike] of Object.entries({
       pass: 'corsa',
       waldring: 'strada',
       waldmoto: 'supermoto',
       capovento: 'tempesta',
       mesaroja: 'fumo',
     })) {
  RUNS.push({
    player_id: ID.Anna,
    track: tr,
    track_hash: PRINT[tr],
    bike,
    time_ms: Math.round((M.times(bike, tr).g - 0.05) * 1000),
  });
}
const BADGE = (name) => (name === 'Anna' ? 'expert' : 'beginner');

// The week's rows as challenge_runs holds them, in the list's order (the fake
// numbers them: rank 1.., total all of them). row(name, ms, o): pro, the keys,
// without LENKHILFE unless o says otherwise.
const row = (name, ms, o) => Object.assign(
    {
      player_id: ID[name],
      name,
      time_ms: ms,
      level: 'pro',
      device: 'keys',
      steer_assist: false,
      created_at: '2026-12-14T10:00:00+00:00',
    },
    o);
// A row as api/challenge.js hands it to the game.
const out = (r, k, me, o) => Object.assign(
    {
      place: k + 1,
      name: r.name,
      me: !!me,
      time: r.time_ms / 1000,
      level: r.level,
      device: r.device,
      steerAssist: r.steer_assist,
      badge: BADGE(r.name),
    },
    o);

// The made-up database: WEEKS[index] the rows of a week, WINS what
// apex_challenge_wins answers, FAIL[name] a status for that function ('runs' /
// 'tapes' for those tables), STORE the stored runs beside RUNS (with their
// tapes: data) as apex_submit keeps them, CH the weekly bests
// apex_challenge_submit keeps, BOARD what apex_board answers. Every call is
// recorded; a request it does not model goes to `wrong` and throws.
let WEEKS = {};
let WINS = [];
let FAIL = {};
let calls = [];
let wrong = [];
let STORE = [];
let CH = {};
let BOARD = [];
let seq = 0;
const COLS = {
  runs: [
    'id',
    'player_id',
    'track',
    'track_hash',
    'bike',
    'level',
    'elec',
    'time_ms',
    'physics',
    'snaps',
    'created_at',
    'weather',
    'device',
    'steer_assist',
  ],
  players: ['id', 'name', 'secret_hash', 'created_at'],
  tapes: ['run_id', 'data'],
};
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const NUM = {
  id: 1,
  run_id: 1,
  time_ms: 1,
};
/**
 * Answers a PostgREST query on a made-up table; throws for anything it does
 * not model.
 * @param {string} name The table: runs, players or tapes.
 * @param {string} q The request path with its query string.
 * @param {!Array<!Object>} rows The table's rows.
 * @return {!Array<!Object>} The rows (or selected columns) it answers.
 */
function table(name, q, rows) {
  const cols = COLS[name];
  const no = (kv) => {
    throw new Error(
        'the made-up database does not model ' + name + '?..' + kv + ' (in ' +
        q + ')');
  };
  // One filter: eq. / neq. / in.(..) on a column, gte. / lte. / lt. on a
  // number column (a whole number) or created_at (an ISO time).
  const test = (k, f, kv) => {
    const m = /^(eq|neq|in|gte|lte|lt)\.(.*)$/.exec(f);
    if (!cols.includes(k) || !m) no(kv);
    const op = m[1];
    const v = m[2];
    if (op === 'in') {
      const list = ((/^\((.*)\)$/.exec(v) || no(kv))[1]).split(',');
      return (r) => list.includes(String(r[k]));
    }
    if (op === 'eq' || op === 'neq') {
      return (r) => (op === 'neq') !== (String(r[k]) === v);
    }
    const num = NUM[k] === 1;
    if (num ? !/^-?\d+$/.test(v) : !(k === 'created_at' && ISO.test(v))) no(kv);
    const x = num ? Number(v) : Date.parse(v);
    const y = (r) => (num ? Number(r[k]) : Date.parse(r[k]));
    return op === 'gte' ? (r) => y(r) >= x :
        op === 'lte'    ? (r) => y(r) <= x :
                          (r) => y(r) < x;
  };
  let sel = null;
  let lim = null;
  let ord = null;
  for (const kv of (q.split('?')[1] || '').split('&')) {
    if (!kv) continue;
    const i = kv.indexOf('=');
    const k = i > 0 ? kv.slice(0, i) : '';
    const v = kv.slice(i + 1);
    if (k === 'select') {
      sel = v.split(',');
      if (sel.some((c) => !cols.includes(c))) no(kv);
      continue;
    }
    if (k === 'limit') {
      if (!/^[1-9]\d*$/.test(v)) no(kv);
      lim = Number(v);
      continue;
    }
    // order: a number column, up or down; then created_at as the records order
    // (api/_records.js).
    if (k === 'order') {
      ord = v.split(',').map((o) => /^(\w+)\.(asc|desc)$/.exec(o));
      if (ord.some(
              (o, j) => !o || !cols.includes(o[1]) ||
                  !(NUM[o[1]] === 1 || (j > 0 && o[1] === 'created_at')))) {
        no(kv);
      }
      continue;
    }
    // or=(a.op.v,b.op.v): a row any of them holds for.
    if (k === 'or') {
      const any = ((/^\((.*)\)$/.exec(v) || no(kv))[1]).split(',').map((f) => {
        const d = f.indexOf('.');
        return test(d > 0 ? f.slice(0, d) : '', f.slice(d + 1), kv);
      });
      rows = rows.filter((r) => any.some((p) => p(r)));
      continue;
    }
    rows = rows.filter(test(k, v, kv));
  }
  const key = (r, c) => (c === 'created_at' ? Date.parse(r[c]) : Number(r[c]));
  // Without an order: as they were put in.
  if (ord) {
    rows = rows.slice().sort((a, b) => {
      for (const o of ord) {
        const d = (key(a, o[1]) - key(b, o[1])) * (o[2] === 'asc' ? 1 : -1);
        if (d) return d;
      }
      return 0;
    });
  }
  if (lim != null) rows = rows.slice(0, lim);
  return sel ? rows.map(
                   (r) => Object.fromEntries(
                       sel.map((c) => [c, r[c] === undefined ? null : r[c]]))) :
               rows;
}
const RPC = {
  apex_challenge_board: ['p_week', 'p_limit'],
  apex_challenge_place: ['p_week', 'p_player'],
  apex_challenge_wins: ['p_before'],
  apex_challenge_submit: [
    'p_week',
    'p_player',
    'p_track',
    'p_bike',
    'p_weather',
    'p_level',
    'p_device',
    'p_steer_assist',
    'p_time_ms',
  ],
  apex_hit: ['p_key', 'p_window', 'p_max'],
  apex_board: ['p_track', 'p_hash', 'p_bike', 'p_limit'],
  apex_rank: ['p_track', 'p_hash', 'p_bike', 'p_player', 'p_weather'],
  apex_submit: [
    'p_player',
    'p_track',
    'p_hash',
    'p_bike',
    'p_level',
    'p_elec',
    'p_time_ms',
    'p_physics',
    'p_snaps',
    'p_tape',
    'p_weather',
    'p_device',
    'p_steer_assist',
  ],
};
const IS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// A weekly time as the SQL takes it (it raises when the weather, device or
// LENKHILFE is missing; the level as runs hold it).
const weekly = (b) => typeof b.p_track === 'string' &&
    typeof b.p_bike === 'string' && ['dry', 'wet'].includes(b.p_weather) &&
    ['easy', 'sport', 'pro'].includes(b.p_level) &&
    ['keys', 'pad'].includes(b.p_device) &&
    typeof b.p_steer_assist === 'boolean' && Number.isInteger(b.p_time_ms) &&
    b.p_time_ms > 0;
const isoNow = () => new Date(C().now()).toISOString();
// The made-up database behind the server's fetch.
global.fetch = async (url, o) => {
  const q = String(url).replace('http://db.test/rest/v1/', '');
  const body = o && o.body ? JSON.parse(o.body) : null;
  calls.push({q, body, method: (o && o.method) || 'GET'});
  const ok = (ans) =>
      ({ok: true, status: 200, text: async () => JSON.stringify(ans)});
  const fail = (st, what) => ({
    ok: false,
    status: st,
    text: async () => JSON.stringify(
        st === 404 ? {
          code: 'PGRST202',
          message: 'Could not find the function public.' + what +
              ' in the schema cache',
        } :
                     {code: 'XX000', message: 'boom'}),
  });
  const bad = (why) => {
    wrong.push(why + ' (' + q + ' ' + JSON.stringify(body) + ')');
    throw new Error('the made-up database does not model ' + why);
  };
  try {
    if (q.startsWith('runs?')) {
      return FAIL.runs ? fail(FAIL.runs, 'runs') :
                         ok(table('runs', q, RUNS.concat(STORE)));
    }
    if (q.startsWith('tapes?')) {
      return FAIL.tapes ?
          fail(FAIL.tapes, 'tapes') :
          ok(table(
              'tapes', q, STORE.map((r) => ({run_id: r.id, data: r.data}))));
    }
    if (q.startsWith('players?')) {
      return ok(table(
          'players', q,
          NAMES.map(
              (n) => (
                  {id: ID[n], name: n, secret_hash: lib.sha(SECRET(ID[n]))}))));
    }
  } catch (e) {
    bad(e.message);
  }
  const f = /^rpc\/(\w+)$/.exec(q);
  const keys = f && RPC[f[1]];
  if (!keys) bad('this request');
  if ((o && o.method) !== 'POST' || !body ||
      JSON.stringify(Object.keys(body).sort()) !==
          JSON.stringify(keys.slice().sort())) {
    bad('these parameters');
  }
  if (('p_week' in body && !Number.isInteger(body.p_week)) ||
      ('p_limit' in body && !Number.isInteger(body.p_limit)) ||
      ('p_before' in body && !Number.isInteger(body.p_before)) ||
      ('p_player' in body && !IS_ID.test(body.p_player)) ||
      (f[1] === 'apex_challenge_submit' && !weekly(body))) {
    bad('these values');
  }
  if (FAIL[f[1]]) return fail(FAIL[f[1]], f[1]);
  if (f[1] === 'apex_hit') return ok(true);
  if (f[1] === 'apex_board') return ok(BOARD);
  if (f[1] === 'apex_rank') {
    return ok([{rank: 3, total: 9, run_id: 5, time_ms: 70000}]);
  }
  // One best per player, track, print, bike and weather, kept with its tape;
  // the older one goes.
  if (f[1] === 'apex_submit') {
    const same = (r) => r.player_id === body.p_player &&
        r.track === body.p_track && r.track_hash === body.p_hash &&
        r.bike === body.p_bike && r.weather === body.p_weather;
    const old = STORE.find(same);
    if (old && old.time_ms <= body.p_time_ms) {
      return ok(
          [{o_run_id: old.id, o_improved: false, o_best_ms: old.time_ms}]);
    }
    const run = {
      id: ++seq,
      player_id: body.p_player,
      track: body.p_track,
      track_hash: body.p_hash,
      bike: body.p_bike,
      weather: body.p_weather,
      level: body.p_level,
      time_ms: body.p_time_ms,
      created_at: isoNow(),
      data: body.p_tape,
    };
    STORE = STORE.filter((r) => !same(r)).concat(run);
    return ok([{o_run_id: run.id, o_improved: true, o_best_ms: run.time_ms}]);
  }
  // A player's first time of the week is kept, a later one only when faster;
  // the place by time, then who was first.
  if (f[1] === 'apex_challenge_submit') {
    const wk = CH[body.p_week] || (CH[body.p_week] = new Map());
    const had = wk.get(body.p_player);
    const improved = !had || body.p_time_ms < had.ms;
    if (improved) wk.set(body.p_player, {ms: body.p_time_ms, at: ++seq});
    const me = wk.get(body.p_player);
    const all = [...wk.values()];
    return ok([{
      o_improved: improved,
      o_best_ms: me.ms,
      o_rank: 1 +
          all.filter((r) => r.ms < me.ms || (r.ms === me.ms && r.at < me.at))
              .length,
      o_total: all.length,
    }]);
  }
  const list = WEEKS[body.p_week] || [];
  if (f[1] === 'apex_challenge_board') {
    return ok(
        list.slice(0, body.p_limit)
            .map(
                (r, k) => Object.assign({rank: k + 1, total: list.length}, r)));
  }
  if (f[1] === 'apex_challenge_place') {
    const k = list.findIndex((r) => r.player_id === body.p_player);
    return ok(
        k < 0 ? [] :
                [{rank: k + 1, total: list.length, time_ms: list[k].time_ms}]);
  }
  return ok(WINS);
};
const rpcCalls = (name) => calls.filter((c) => c.q === 'rpc/' + name);
const winsCalls = () => rpcCalls('apex_challenge_wins');
const weekCalls = () =>
    calls.filter((c) => c.q.startsWith('rpc/apex_challenge_'));
// The copy check's asks (standing asks runs? without time_ms).
const copyCalls = () =>
    calls.filter((c) => c.q.startsWith('runs?') && c.q.includes('time_ms='));
const tapeCalls = () => calls.filter((c) => c.q.startsWith('tapes?'));
// The week's copy check's asks; the board's asks other riders' only.
const weekCopyCalls = () => copyCalls().filter((c) => c.q.includes('&or=('));

// What the server says in its log while a case runs (kept out of the output;
// a case looks at it).
let said = [];
for (const k of ['log', 'info', 'warn', 'error', 'debug']) {
  console[k] = (...a) => {
    said.push(k + ': ' + a.map(String).join(' '));
  };
}
const print = (s) => process.stdout.write(s + '\n');
const ALL_IDS = NAMES.map((n) => ID[n]).concat(NOBODY);
const clean = () => {
  if (cMod.api) C().reset();
  for (const id of ALL_IDS) {
    lib.forget(id);
  }
  WEEKS = {};
  WINS = [];
  FAIL = {};
  calls = [];
  wrong = [];
  said = [];
  STORE = [];
  CH = {};
  BOARD = [];
};
// Every answer of the run: the secrets case looks for secrets and ids in
// them.
const ANSWERS = [];
const resOf = () => ({
  headers: {},
  setHeader(k, v) {
    this.headers[k] = v;
  },
  end(t) {
    this.text = t;
    this.out = JSON.parse(t);
    ANSWERS.push(t);
  },
});
/**
 * GET /api/challenge with the server's clock at `at`.
 * @param {string|number} at The time: an ISO time or ms.
 * @param {!Object=} query The request's query.
 * @param {string=} method The HTTP method, GET when not given.
 * @return {!Promise<!Object>} The response (headers, statusCode, text, out).
 */
async function ask(at, query, method) {
  C().now = () => (typeof at === 'number' ? at : Date.parse(at));
  const res = resOf();
  await api()({method: method || 'GET', query: query || {}, headers: {}}, res);
  assert.deepStrictEqual(
      wrong, [], 'a request the made-up database does not model');
  return res;
}
const keys = (o) => Object.keys(o).sort();
const FULL = ['available', 'me', 'now', 'of', 'prev', 'rows', 'week'];
const OFF = ['available', 'now', 'week'];
// Week 4: KW 2 of 2027.
const W4 = {
  start: Date.parse('2027-01-10T23:00:00Z'),
  end: Date.parse('2027-01-17T23:00:00Z'),
};
const MIN = 60000;

// The physics step [s].
const H = 1 / 120;
/**
 * The AI rides a track on a bike, dry, on the keys (to the top of a pass, or
 * to the end of a circuit's first lap), taped the way the game does (as
 * tools/net/verify-weather.js and ranks.check.js record).
 * @param {string} trackId The track.
 * @param {string} bike The bike.
 * @param {number} pace The AI's pace.
 * @param {number} seed The AI's seed.
 * @param {boolean=} keys Ride as a player on the keys with LENKHILFE (the
 *     game's default): the steer key held (+-1) the way the road ahead
 *     bends, throttle and brakes on or off. Otherwise the AI's own inputs.
 * @return {{packed: !Object, time: number}} The packed tape and its time [s].
 */
function record(trackId, bike, pace, seed, keys) {
  const t = lib.track(trackId).t;
  const b = new AX.Bike(
      AX.BIKES[bike], t,
      {assist: AX.makeAssist('pro'), isPlayer: true, weather: 'dry'});
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, pace, seed);
  ai.react = 0;
  const e0 = Object.assign({}, b.assist.elec);
  const snap = AX.snapBike(b);
  const inp = [];
  const fl = [];
  const st = [];
  const q = {};
  let time = null;
  if (!t.open) {
    b.onLap = (_, lap, lapTime) => {
      if (lap === 1 && lapTime > 0) time = lapTime;
    };
  }
  for (let i = 0; i < 120 * 400 && time == null; i++) {
    const a = ai.update(H, [b], i * H);
    Object.assign(a, {analog: false, steerAnalog: false});
    if (keys) {
      const need = AX.Input.roadNeed(
          b, Math.max(0, b.vx * Math.cos(b.yaw) + b.vz * Math.sin(b.yaw)));
      Object.assign(a, {
        steer: Math.abs(need) > 0.06 ? Math.sign(need) : 0,
        throttle: a.throttle > 0.5 ? 1 : 0,
        brake: a.brake > 0.3 ? 1 : 0,
        leanAssist: true,
      });
    }
    AX.quantInput(a, q);
    b.step(H, q);
    inp.push(q.steer, q.throttle, q.brake, q.rearBrake, q.bodyX, q.bodyY);
    fl.push(AX.packFlags(q));
    if (i % 4 === 0) {
      for (const k of AX.TAPE_ST) {
        st.push(b[k] || 0);
      }
    }
    if (t.open && b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      time = b.time - (b.speed > 1 ? over / b.speed : 0);
    }
    assert(!b.crashed, 'the AI fell at step ' + i);
  }
  assert(time != null, 'the AI did not finish');
  return {
    packed: AX.packTape({
      n: fl.length,
      snap,
      inp,
      fl,
      st,
      ev: [],
      level: 'pro',
      elec0: e0,
      weather: 'dry',
    }),
    time,
  };
}
// The tapes, recorded once (well under a second each): A and B two rides up
// the Pass on the Saetta (week 5's) 0.05 s apart, K one on the Corsa, L a lap
// of Capo Vento on the Corsa (week 0's); KA and KB two rides up the Pass on
// the Saetta on the keys with LENKHILFE, 0.26 s apart (recorded when first
// asked for).
let REC = null;
let KEYS = null;
const rec = () => REC || (REC = {
                    A: record('pass', 'saetta', 0.85, 3),
                    B: record('pass', 'saetta', 0.85, 4),
                    K: record('pass', 'corsa', 0.85, 3),
                    L: record('capovento', 'corsa', 0.85, 3),
                  });
const recKeys = () => KEYS || (KEYS = {
                        KA: record('pass', 'saetta', 0.6, 3, true),
                        KB: record('pass', 'saetta', 0.6, 4, true),
                      });
const msOf = (r) => Math.round(r.time * 1000);
const zipped = (o) =>
    'gz:' + zlib.gzipSync(JSON.stringify(o)).toString('base64');
// A stored run on the Pass, Saetta, dry (week 5's), with its tape as
// apex_submit keeps it ('gz:' + base64) or, plain JSON, as older ones.
const stored = (who, r, o, plain) => Object.assign(
    {
      id: ++seq,
      player_id: ID[who],
      track: 'pass',
      track_hash: PRINT.pass,
      bike: 'saetta',
      weather: 'dry',
      level: 'pro',
      time_ms: msOf(r),
      created_at: '2027-02-01T08:00:00.000Z',
    },
    o, {data: plain ? JSON.stringify(r.packed) : zipped(r.packed)});
// r with its packed tape edited by f(ch, packed), as a copier might edit it.
const shift = (r, f) => {
  const p = JSON.parse(JSON.stringify(r.packed));
  f(p.ch, p);
  return {packed: p, time: r.time};
};
// Steps after the finish line (the top of a pass, a circuit's line): the
// server never rides them (api/_verify.js stops at the line), so a tape can
// have any number of them. pad: n raised by a tenth, every input held.
// padOther: other inputs there, each 0.5 off.
const pad = (c, p) => {
  p.n = Math.ceil(p.n * 1.1);
};
const padOther = (c, p) => {
  const n0 = p.n;
  p.n = Math.ceil(n0 * 1.1);
  for (let k = 0; k < 6; k++) {
    const v = c[k].length ? c[k][c[k].length - 1] : 0;
    const lo = k === 0 || k === 4 || k === 5 ? -1 : 0;
    c[k].push(n0, v - lo > 0.5 ? v - 0.5 : v + 0.5);
  }
};
/**
 * POST /api/run as the game sends it, by `who`, with the server's clock at
 * `at`; asserts a 200.
 * @param {string} at The time, an ISO time.
 * @param {string} who The rider's name.
 * @param {{packed: !Object, time: number}} r A recorded tape.
 * @param {!Object=} o The rest of the body (the Pass on the Saetta unless it
 *     says otherwise).
 * @return {!Promise<!Object>} The response.
 */
async function post(at, who, r, o) {
  C().now = () => Date.parse(at);
  const res = resOf();
  const body = Object.assign(
      {
        player: {id: ID[who], secret: SECRET(ID[who])},
        track: 'pass',
        bike: 'saetta',
        time: r.time,
        tape: r.packed,
        physics: lib.PHYSICS,
      },
      o);
  await mod(runMod, 'api/run.js')({method: 'POST', body, headers: {}}, res);
  assert.deepStrictEqual(
      wrong, [], 'a request the made-up database does not model');
  assert.strictEqual(res.statusCode, 200, res.text + ' ' + said.join(' | '));
  return res;
}
// Week 7, KW 5: the Pass, the Saetta, clear.
const W7 = '2027-02-01T12:00:00Z';
const W7_START = '2027-01-31T23:00:00.000Z';
const NINE = [
  'best',
  'improved',
  'kept',
  'ok',
  'rank',
  'rankAll',
  'runId',
  'snaps',
  'time',
];
const NINE_WEEK = NINE.concat('week').sort();
// The board's copy check (api/run.js, a pass run or a best lap, before it is
// written): the same two asks as the week's (copyQuery), other riders' runs
// only.
const boardQuery = (track, ms, pid) => copyQuery(track, ms, pid, null);
// The copy check's two asks: the 5 stored runs nearest at or above the ride's
// ms (up to 1 s slower), the 5 nearest below it (up to 1 s faster).
const copyQuery = (track, ms, pid, start) => {
  const q = 'runs?select=id&track=eq.' + track + '&track_hash=eq.' +
      PRINT[track] + '&bike=eq.' + (track === 'pass' ? 'saetta' : 'corsa') +
      '&weather=eq.dry';
  const who = start == null ?
      '&player_id=neq.' + pid :
      '&or=(player_id.neq.' + pid + ',created_at.lt.' + start + ')';
  return [
    q + '&time_ms=gte.' + ms + '&time_ms=lte.' + (ms + 1000) + who +
        '&order=time_ms.asc&limit=5',
    q + '&time_ms=gte.' + (ms - 1000) + '&time_ms=lt.' + ms + who +
        '&order=time_ms.desc&limit=5',
  ];
};

// A ride refused for the board as another rider's (api/_copy.js): that and
// nothing else, nothing written, the week not asked.
const REFUSED = {
  ok: false,
  reason: 'copy',
};
const refused = (res, why) => {
  assert.deepStrictEqual(res.out, REFUSED, why);
  assert.strictEqual(rpcCalls('apex_submit').length, 0, why);
  assert.deepStrictEqual(weekCalls(), [], why);
};
// The ms a tape rides to on the server (the answer of a refused one has no
// time).
const ridesTo = (r) => {
  const v = require('../../api/_verify.js')
                .verify(lib.track('pass'), 'saetta', r.packed, null);
  assert(v.ok, JSON.stringify(v));
  return Math.round(v.time * 1000);
};

let bad = 0;
// The cases, run in order; each name says what it proves.
const T = {
  'api/_lib.js loads js/challenge.js (AX.Challenge on the server)':
      async () => {
        assert(LIB_LOADS_IT, 'AX.Challenge is not there after api/_lib.js');
      },
  'a test week: the week, its two rows mapped, of 2, no week before, no wins asked':
      async () => {
        clean();
        WEEKS[-1] = [
          row('Anna', 83123),
          row('Ben', 84500, {level: 'easy', device: 'pad', steer_assist: true}),
        ];
        const at = '2026-12-07T12:00:00Z';
        const res = await ask(at);
        assert.strictEqual(res.statusCode, 200, res.text);
        assert.deepStrictEqual(keys(res.out), FULL);
        assert.strictEqual(res.out.available, true);
        assert.strictEqual(res.out.now, Date.parse(at));
        assert.deepStrictEqual(res.out.week, {
          index: -1,
          kw: 50,
          year: 2026,
          test: true,
          start: Date.parse('2026-12-06T23:00:00Z'),
          end: Date.parse('2026-12-13T23:00:00Z'),
          combo: {track: 'kesselberg', bike: 'strada', sky: 'violet'},
        });
        assert.strictEqual(res.out.prev, null);
        assert.strictEqual(res.out.me, null);
        assert.strictEqual(res.out.of, 2);
        assert.deepStrictEqual(
            res.out.rows, WEEKS[-1].map((r, k) => out(r, k)));
        assert.deepStrictEqual(
            rpcCalls('apex_challenge_board').map((c) => c.body),
            [{p_week: -1, p_limit: 50}]);
        assert.strictEqual(
            winsCalls().length, 0, 'apex_challenge_wins asked in a test week');
        assert.deepStrictEqual(said, []);
      },
  'week 0 (now, 17.12.2026): index 0, KW 51, not a test week, no week before (the test week before it never makes a win), no wins asked; an empty list is of 0':
      async () => {
        clean();
        // A test week's rows before it: never the week before's winner.
        WEEKS[-1] = [row('Anna', 90000), row('Ben', 91000), row('Cleo', 92000)];
        const res = await ask('2026-12-17T12:00:00Z');
        assert.strictEqual(res.statusCode, 200, res.text);
        assert.strictEqual(res.out.available, true);
        assert.deepStrictEqual(res.out.week, {
          index: 0,
          kw: 51,
          year: 2026,
          test: false,
          start: Date.parse('2026-12-13T23:00:00Z'),
          end: Date.parse('2026-12-20T23:00:00Z'),
          combo: {track: 'capovento', bike: 'saetta', sky: 'blue'},
        });
        assert.strictEqual(res.out.prev, null);
        assert.deepStrictEqual(res.out.rows, []);
        assert.strictEqual(res.out.of, 0);
        assert.deepStrictEqual(
            rpcCalls('apex_challenge_board').map((c) => c.body),
            [{p_week: 0, p_limit: 50}]);
        assert.strictEqual(winsCalls().length, 0);
      },
  'the winner of the week before: 3 players make one (his wins at least 1), 2 do not, the wins failing changes nothing else':
      async () => {
        const at = '2027-01-12T12:00:00Z';
        const week1 =
            [row('Anna', 90000), row('Ben', 91000), row('Cleo', 92000)];
        clean();
        WEEKS[3] = week1;
        WEEKS[4] = [row('Dario', 95000)];
        let res = await ask(at);
        assert.strictEqual(res.statusCode, 200, res.text);
        assert.strictEqual(res.out.week.index, 4);
        assert.strictEqual(res.out.week.kw, 2);
        assert.deepStrictEqual(res.out.prev, {
          index: 3,
          kw: 1,
          combo: {track: 'kesselberg', bike: 'duetto', sky: 'blue'},
          of: 3,
          winner: {name: 'Anna', time: 90, badge: 'expert', wins: 1},
        });
        assert.deepStrictEqual(
            rpcCalls('apex_challenge_board')
                .map((c) => c.body)
                .sort((a, b) => a.p_week - b.p_week),
            [{p_week: 3, p_limit: 1}, {p_week: 4, p_limit: 50}]);
        assert.deepStrictEqual(winsCalls().map((c) => c.body), [{p_before: 4}]);
        clean();
        WEEKS[3] = week1;
        WINS = [{player_id: ID.Anna, wins: 3, last_week: 3}];
        res = await ask(at);
        assert.deepStrictEqual(
            res.out.prev.winner,
            {name: 'Anna', time: 90, badge: 'expert', wins: 3});
        clean();
        WEEKS[3] = week1.slice(0, 2);
        res = await ask(at);
        assert.deepStrictEqual(res.out.prev, {
          index: 3,
          kw: 1,
          combo: {track: 'kesselberg', bike: 'duetto', sky: 'blue'},
          of: 2,
          winner: null,
        });
        clean();
        WEEKS[3] = week1;
        FAIL.apex_challenge_wins = 500;
        res = await ask(at);
        assert.strictEqual(res.statusCode, 200, res.text);
        assert.strictEqual(res.out.available, true);
        assert.deepStrictEqual(
            res.out.prev.winner,
            {name: 'Anna', time: 90, badge: 'expert', wins: 1});
        assert.deepStrictEqual(res.out.rows, []);
      },
  'your place: an id with a time this week, one without, and nonsense that never reaches a request':
      async () => {
        // Dario 4th: 83.21 s.
        clean();
        WEEKS[4] = NAMES.map((n, k) => row(n, 80000 + k * 1070));
        const at = '2027-01-12T12:00:00Z';
        let res = await ask(at, {player: ID.Dario});
        assert.deepStrictEqual(res.out.me, {place: 4, of: 9, time: 83.21});
        assert.strictEqual(res.out.of, 9);
        assert.deepStrictEqual(
            res.out.rows,
            WEEKS[4].map((r, k) => out(r, k, r.name === 'Dario')));
        assert.deepStrictEqual(
            rpcCalls('apex_challenge_place').map((c) => c.body),
            [{p_week: 4, p_player: ID.Dario}]);
        clean();
        WEEKS[4] = [row('Anna', 80000)];
        res = await ask(at, {player: NOBODY});
        assert.strictEqual(res.out.me, null);
        assert.strictEqual(rpcCalls('apex_challenge_place').length, 1);
        assert.deepStrictEqual(res.out.rows.map((r) => r.me), [false]);
        for (const player
                 of ['nonsense', ID.Anna.toUpperCase(), ID.Anna + ',' + ID.Ben,
                     ID.Anna + '&p_week=3', '-'.repeat(36),
                     ID.Anna.replace(/-/g, '0').slice(0, 32) + '----',
                     'abcdef00a0000-4000-8000-000000000001']) {
          clean();
          WEEKS[4] = [row('Anna', 80000)];
          res = await ask(at, {player});
          assert.strictEqual(res.statusCode, 200, res.text);
          assert.strictEqual(res.out.me, null, player);
          assert.deepStrictEqual(
              res.out.rows.map((r) => r.me), [false], player);
          assert.strictEqual(
              rpcCalls('apex_challenge_place').length, 0, player);
          assert(
              !JSON.stringify(calls).includes(player),
              'a request with ' + player);
        }
      },
  'wins in rows: only the winner\'s row has wins, no other key added':
      async () => {
        clean();
        WEEKS[4] = [row('Ben', 80000), row('Anna', 81000), row('Cleo', 82000)];
        WINS = [{player_id: ID.Anna, wins: 3, last_week: 3}];
        const res = await ask('2027-01-12T12:00:00Z');
        assert.deepStrictEqual(res.out.rows, [
          out(WEEKS[4][0], 0),
          out(WEEKS[4][1], 1, false, {wins: 3}),
          out(WEEKS[4][2], 2),
        ]);
        assert.deepStrictEqual(
            res.out.rows.map((r) => 'wins' in r), [false, true, false]);
      },
  'the SQL not run yet: { available: false, now, week } and nothing else; the wins\' 404 remembered 10 minutes and said once':
      async () => {
        clean();
        FAIL = {
          apex_challenge_board: 404,
          apex_challenge_place: 404,
          apex_challenge_wins: 404,
        };
        WEEKS[4] = [row('Anna', 80000)];
        const t0 = Date.parse('2027-01-12T12:00:00Z');
        for (const [t, query] of [[t0, {}], [t0 + MIN, {player: ID.Anna}]]) {
          const res = await ask(t, query);
          assert.strictEqual(res.statusCode, 200, res.text);
          assert.deepStrictEqual(keys(res.out), OFF);
          assert.strictEqual(res.out.available, false);
          assert.strictEqual(res.out.now, t);
          assert.strictEqual(res.out.week.index, 4);
          assert.strictEqual(res.out.week.kw, 2);
        }
        assert.strictEqual(
            winsCalls().length, 1, winsCalls().length + ' wins calls');
        assert.strictEqual(said.length, 1, said.join(' | '));
        assert(/warn/.test(said[0]));
        assert.strictEqual(
            calls.filter((c) => c.q.startsWith('runs?')).length, 0,
            'standing asked for an answer that has no rows');
        // 11 minutes on, still not run: asked again, nothing more in the log
        // (once an instance).
        let res = await ask(t0 + 11 * MIN);
        assert.strictEqual(res.out.available, false);
        assert.strictEqual(winsCalls().length, 2);
        assert.strictEqual(said.length, 1, said.join(' | '));
        // 22 minutes on, the SQL run meanwhile: asked again, picked up without
        // a deploy, nothing more in the log.
        FAIL = {};
        WINS = [{player_id: ID.Anna, wins: 1, last_week: 3}];
        res = await ask(t0 + 22 * MIN);
        assert.strictEqual(res.out.available, true);
        assert.strictEqual(winsCalls().length, 3);
        assert.deepStrictEqual(
            res.out.rows, [out(WEEKS[4][0], 0, false, {wins: 1})]);
        assert.strictEqual(said.length, 1, said.join(' | '));
      },
  'a failing database: the list or the own place at 500 gives { available: false, now, week }; the badges at 500 give badge null':
      async () => {
        const at = '2027-01-12T12:00:00Z';
        for (const f of ['apex_challenge_board', 'apex_challenge_place']) {
          clean();
          FAIL[f] = 500;
          WEEKS[4] = [row('Anna', 80000)];
          const res = await ask(at, {player: ID.Anna});
          assert.strictEqual(res.statusCode, 200, res.text);
          assert.deepStrictEqual(keys(res.out), OFF, f);
          assert.strictEqual(res.out.available, false, f);
          assert(
              said.some((s) => /warn/.test(s)),
              'not said in the log (' + f + ')');
        }
        clean();
        FAIL.runs = 500;
        WEEKS[4] = [row('Anna', 80000), row('Ben', 81000), row('Cleo', 82000)];
        WEEKS[3] = WEEKS[4];
        const res = await ask(at);
        assert.strictEqual(res.out.available, true);
        assert.deepStrictEqual(
            res.out.rows.map((r) => r.badge), [null, null, null]);
        assert.strictEqual(res.out.prev.winner.badge, null);
        assert.strictEqual(res.out.prev.winner.name, 'Anna');
      },
  'wins kept: 10 minutes per week, not in a week\'s first 2 minutes, a new week asks for one more, a failure is not kept but answers the last count of the same weeks':
      async () => {
        const t0 = Date.parse('2027-01-12T12:00:00Z');
        clean();
        for (const t of [t0, t0 + 9 * MIN]) {
          await ask(t);
        }
        assert.strictEqual(winsCalls().length, 1, 'two asks within 10 minutes');
        await ask(t0 + 11 * MIN);
        assert.strictEqual(winsCalls().length, 2, 'kept past 10 minutes');
        clean();
        for (const t of [W4.start + MIN, W4.start + MIN + 1000]) {
          await ask(t);
        }
        assert.strictEqual(winsCalls().length, 2, 'kept 1 minute into a week');
        await ask(W4.start + 3 * MIN);
        await ask(W4.start + 4 * MIN);
        assert.strictEqual(
            winsCalls().length, 3, 'not kept 3 minutes into a week');
        clean();
        await ask(W4.end - 3 * MIN);
        await ask(W4.end + 5 * MIN);
        await ask(W4.end + 6 * MIN);
        assert.deepStrictEqual(
            winsCalls().map((c) => c.body), [{p_before: 4}, {p_before: 5}]);
        clean();
        FAIL.apex_challenge_wins = 500;
        await ask(t0);
        await ask(t0 + MIN);
        assert.strictEqual(winsCalls().length, 2, 'a failure kept');
        assert.strictEqual(said.length, 2, said.join(' | '));
        // A failure once a count is kept (its 10 minutes over): that count
        // again, stale but right. Not none, which would take every winner's
        // emblem off the answer and make the game think a win was taken back;
        // still said and asked again next time. Not the count of other weeks: a
        // new week (one more finished) with the wins failing has none.
        const BEN = {[ID.Ben]: {wins: 2, last: 3}};
        clean();
        WINS = [{player_id: ID.Ben, wins: 2, last_week: 3}];
        C().now = () => t0;
        assert.deepStrictEqual(await C().wins(), BEN);
        FAIL.apex_challenge_wins = 500;
        C().now = () => t0 + 11 * MIN;
        assert.deepStrictEqual(
            await C().wins(), BEN, 'a failure after a kept count: that count');
        assert.strictEqual(said.length, 1, said.join(' | '));
        C().now = () => t0 + 12 * MIN;
        assert.deepStrictEqual(await C().wins(), BEN);
        assert.strictEqual(winsCalls().length, 3, 'a failure kept');
        C().now = () => W4.end + 5 * MIN;
        assert.deepStrictEqual(
            await C().wins(), {},
            'a failure in a new week: the count of the weeks before it is not had');
        clean();
        C().now = () => t0;
        assert.deepStrictEqual(await C().wins(), {});
        WINS = [{player_id: ID.Ben, wins: 2, last_week: 3}];
        C().reset();
        assert.deepStrictEqual(
            await C().wins(), {[ID.Ben]: {wins: 2, last: 3}},
            'reset() keeps nothing');
        C().now = () => Date.parse('2026-12-17T12:00:00Z');
        C().reset();
        calls = [];
        assert.deepStrictEqual(await C().wins(), {});
        assert.strictEqual(winsCalls().length, 0, 'asked in week 0');
      },
  'C.current() is the week of C.now(); C.missing() knows a 404 from the database':
      async () => {
        C().now = () => Date.parse('2027-02-01T12:00:00Z');
        assert.deepStrictEqual(
            C().current(),
            AX.Challenge.week(Date.parse('2027-02-01T12:00:00Z')));
        assert.strictEqual(C().current().index, 7);
        assert.strictEqual(
            C().missing(new Error('database 404: {"code":"PGRST202"}')), true);
        assert.strictEqual(C().missing(new Error('database 500: boom')), false);
        assert.strictEqual(
            C().missing(new Error('no database configured')), false);
      },
  'a WOCHE pass run counts: the 9 keys and week, the week\'s RPC with what apex_submit got, the copy check asked as it should be':
      async () => {
        clean();
        const {A} = rec();
        // Claimed a little off: the server's time counts.
        const res = await post(W7, 'Ella', A, {week: 7, time: A.time + 0.03});
        const t = Math.round(res.out.time * 1000);
        assert.strictEqual(t, msOf(A));
        assert.deepStrictEqual(keys(res.out), NINE_WEEK);
        assert(res.out.ok && res.out.kept && res.out.improved, res.text);
        assert.deepStrictEqual(res.out.week, {
          index: 7,
          counted: true,
          improved: true,
          best: t,
          place: 1,
          of: 1,
        });
        assert.strictEqual(rpcCalls('apex_challenge_submit').length, 1);
        assert.strictEqual(rpcCalls('apex_submit').length, 1);
        const wk = rpcCalls('apex_challenge_submit')[0].body;
        const run = rpcCalls('apex_submit')[0].body;
        assert.deepStrictEqual(wk, {
          p_week: 7,
          p_player: ID.Ella,
          p_track: 'pass',
          p_bike: 'saetta',
          p_weather: 'dry',
          p_level: run.p_level,
          p_device: run.p_device,
          p_steer_assist: run.p_steer_assist,
          p_time_ms: run.p_time_ms,
        });
        assert.deepStrictEqual(
            [
              run.p_level,
              run.p_device,
              run.p_steer_assist,
              run.p_weather,
              run.p_time_ms,
            ],
            ['pro', 'keys', false, 'dry', t]);
        assert.deepStrictEqual(
            copyCalls().map((c) => c.q),
            boardQuery('pass', t, ID.Ella)
                .concat(copyQuery('pass', t, ID.Ella, W7_START)));
        assert.strictEqual(
            tapeCalls().length, 0,
            'tapes asked for with no stored run near it');
        assert.deepStrictEqual(said, []);
      },
  'late: a run of another week counts for none (no week RPC, no week copy check), kept on the board all the same':
      async () => {
        const {A} = rec();
        // The second: ridden on Sunday 23:58, handed in on Monday 0:01.
        for (const [at, week] of [
                 [W7, 6], ['2027-01-31T23:01:00Z', 6], [W7, 8], [W7, -1]]) {
          clean();
          const res = await post(at, 'Ella', A, {week});
          assert.deepStrictEqual(
              res.out.week, {index: 7, counted: false, reason: 'late'},
              at + ' ' + week);
          assert(res.out.ok && res.out.kept, res.text);
          assert.deepStrictEqual(keys(res.out), NINE_WEEK);
          assert.strictEqual(rpcCalls('apex_submit').length, 1);
          assert.deepStrictEqual(weekCalls(), []);
          assert.deepStrictEqual(weekCopyCalls(), []);
        }
        // Late before combo.
        clean();
        const res = await post(W7, 'Ella', rec().K, {bike: 'corsa', week: 6});
        assert.deepStrictEqual(
            res.out.week, {index: 7, counted: false, reason: 'late'});
      },
  'combo: another bike, or the week\'s bike on another track, counts for none':
      async () => {
        const {K} = rec();
        // Week 7 is the Saetta's; week 2 the Corsa's, on Capo Vento.
        for (const [at, week, index] of [
                 [W7, 7, 7], ['2026-12-28T12:00:00Z', 2, 2]]) {
          clean();
          const res = await post(at, 'Ella', K, {bike: 'corsa', week});
          assert.deepStrictEqual(
              res.out.week, {index, counted: false, reason: 'combo'});
          assert(res.out.ok && res.out.kept, res.text);
          assert.deepStrictEqual(weekCalls(), []);
          assert.deepStrictEqual(weekCopyCalls(), []);
        }
      },
  'copy: another rider\'s stored tape within 1 s (refused for the board, the week not asked), also with st gone, the revs moved, other flags, inputs past the clamp or steps after the finish; the nearest looked at; his own from before the week (a copy for the week only); not one from this week, not another ride of the same ms':
      async () => {
        const {A, B} = rec();
        const t = msOf(A);
        const COPY = {index: 7, counted: false, reason: 'copy'};
        clean();
        STORE = [stored('Ben', A, {time_ms: t + 400})];
        let res = await post(W7, 'Ella', A, {week: 7});
        refused(res);
        assert.deepStrictEqual(weekCalls(), []);
        assert.deepStrictEqual(
            tapeCalls().map((c) => c.q),
            ['tapes?select=run_id,data&run_id=in.(' + STORE[0].id + ')']);
        // What a copier changes that the ride does not depend on: the positions
        // to check against gone, the start's revs moved.
        const m = JSON.parse(JSON.stringify(A.packed));
        delete m.st;
        m.snap.rpm += 50;
        clean();
        STORE = [stored('Ben', A, {time_ms: t - 700})];
        res = await post(W7, 'Ella', {packed: m, time: A.time}, {week: 7});
        refused(res);
        assert.deepStrictEqual(weekCalls(), []);
        // His own ride, stored before the week began (a plain JSON tape, as
        // older ones): handed in again it is no ride of this week.
        clean();
        STORE =
            [stored('Ella', A, {created_at: '2027-01-31T22:59:59.999Z'}, true)];
        res = await post(W7, 'Ella', A, {week: 7});
        assert.deepStrictEqual(res.out.week, COPY);
        assert.deepStrictEqual(weekCalls(), []);
        // His own, stored this week: not looked at; it counts.
        clean();
        STORE = [stored('Ella', A, {created_at: W7_START})];
        res = await post(W7, 'Ella', A, {week: 7});
        assert.deepStrictEqual(res.out.week, {
          index: 7,
          counted: true,
          improved: true,
          best: t,
          place: 1,
          of: 1,
        });
        assert.deepStrictEqual(tapeCalls(), []);
        // Another rider's own ride of the very same ms: looked at, not a copy
        // (a fifth of its steps alike). Two tape asks: the board's look, the
        // week's.
        clean();
        STORE = [stored('Ben', B, {time_ms: t})];
        res = await post(W7, 'Ella', A, {week: 7});
        assert.deepStrictEqual(res.out.week, {
          index: 7,
          counted: true,
          improved: true,
          best: t,
          place: 1,
          of: 1,
        });
        assert.strictEqual(tapeCalls().length, 2);
        // What is the same: the six inputs as the server rides them (clamped to
        // what keys and pads give), each within 0.01; never the flags. A stored
        // tape with all six inputs 0.008 off is a copy, one with the throttle
        // 0.02 off is not. Other flags in every step (the wheelie bit 16, which
        // no physics reads, or the auto hang-off), inputs pushed past the
        // clamp, or steps after the finish line (n raised, other inputs there:
        // never ridden) do not make it another ride. Every input at the end of
        // its range pushed past it: the server clamps it back.
        const past = (c) => {
          for (const k of [0, 4, 5]) {
            for (let i = 1; i < c[k].length; i += 2) {
              if (Math.abs(c[k][i]) >= 1) c[k][i] *= 3;
            }
          }
          for (const k of [1, 2, 3]) {
            for (let i = 1; i < c[k].length; i += 2) {
              c[k][i] = c[k][i] <= 0 ? -1 : c[k][i] >= 1 ? 2 : c[k][i];
            }
          }
        };
        const VARIANTS = [
          [
            'six inputs 0.008 off',
            (c) => {
              for (let k = 0; k < 6; k++) {
                for (let i = 1; i < c[k].length; i += 2) {
                  c[k][i] += 0.008;
                }
              }
            },
            'copy',
          ],
          [
            'the throttle 0.02 off',
            (c) => {
              for (let i = 1; i < c[1].length; i += 2) {
                c[1][i] += 0.02;
              }
            },
            null,
          ],
          [
            'other flags in every step',
            (c) => {
              c[6] = [0, AX.packFlags({autoHang: true})];
            },
            'copy',
          ],
          [
            'the wheelie bit in every step',
            (c) => {
              for (let i = 1; i < c[6].length; i += 2) {
                c[6][i] |= 16;
              }
            },
            'copy',
          ],
          [
            'the brake 0 -> -1 in every step',
            (c) => {
              for (let i = 1; i < c[2].length; i += 2) {
                if (c[2][i] === 0) c[2][i] = -1;
              }
            },
            'copy',
          ],
          ['every input past the clamp', past, 'copy'],
          ['n padded past the finish', pad, 'copy'],
          ['other inputs past the finish', padOther, 'copy'],
        ];
        for (const [why, ch, reason] of VARIANTS) {
          clean();
          STORE = [stored('Ben', shift(A, ch))];
          res = await post(W7, 'Ella', A, {week: 7});
          if (reason) {
            refused(res, why);
          } else {
            assert.deepStrictEqual(
                res.out.week, {
                  index: 7,
                  counted: true,
                  improved: true,
                  best: t,
                  place: 1,
                  of: 1,
                },
                why);
          }
          assert.strictEqual(tapeCalls().length, reason ? 1 : 2, why);
        }
        // ... and the other way round: Ben's ride stored as it was, Ella hands
        // it in with one of these edits. Ridden again it is the same ride to
        // the millisecond (none of them changes it), and a copy.
        for (const [why, ch] of VARIANTS.slice(3)) {
          clean();
          STORE = [stored('Ben', A)];
          res = await post(W7, 'Ella', shift(A, ch), {week: 7});
          assert.strictEqual(ridesTo(shift(A, ch)), t, why);
          refused(res, why);
          assert.deepStrictEqual(weekCalls(), [], why);
        }
        // ... and both: Ben's tape stored with steps after the top (held),
        // Ella's with other inputs there. The same ride, a copy (only the steps
        // the server rode of hers are compared, not those of the longer of the
        // two).
        clean();
        STORE = [stored('Ben', shift(A, pad))];
        res = await post(W7, 'Ella', shift(A, padOther), {week: 7});
        assert.strictEqual(ridesTo(shift(A, padOther)), t);
        refused(res, 'both past the finish');
        assert.deepStrictEqual(weekCalls(), []);
        // Two other rides (A handed in, B stored at its ms), each taped on for
        // as long again after the line with every input let go: alike there,
        // but those steps were never ridden, so no copy.
        const letGo = (c, p) => {
          const n0 = p.n;
          p.n = 2 * n0;
          for (let k = 0; k < 6; k++) {
            c[k].push(n0, 0);
          }
        };
        clean();
        STORE = [stored('Ben', shift(B, letGo), {time_ms: t})];
        res = await post(W7, 'Ella', shift(A, letGo), {week: 7});
        assert.deepStrictEqual(
            res.out.week,
            {index: 7, counted: true, improved: true, best: t, place: 1, of: 1},
            'other rides, alike after the line');
        assert.strictEqual(tapeCalls().length, 2);
        // The nearest stored runs are the ones looked at, 5 at or above its ms
        // and 5 below: with 12 other rides up to 1 s faster and 6 up to 0.6 s
        // slower stored before it, the copied ride (at its very ms, as a copy
        // rides again) is still fetched, and no other ride but the nearest;
        // without it, it counts.
        const decoys = [];
        for (let k = 1; k <= 12; k++) {
          decoys.push(
              stored('Ben', B, {player_id: uid(100 + k), time_ms: t - 80 * k}));
        }
        for (let k = 1; k <= 6; k++) {
          decoys.push(stored(
              'Ben', B, {player_id: uid(200 + k), time_ms: t + 100 * k}));
        }
        const orig = stored('Ben', A);
        const below = decoys.slice(0, 5).map((r) => r.id);
        const above = decoys.slice(12).map((r) => r.id);
        const fetched = () => tapeCalls().map(
            (c) => /in\.\(([\d,]*)\)$/.exec(c.q)[1].split(',').map(Number).sort(
                (x, y) => x - y));
        clean();
        STORE = decoys.concat(orig);
        res = await post(W7, 'Ella', A, {week: 7});
        refused(res, 'the copied ride among 18 others');
        assert.deepStrictEqual(
            fetched(),
            [[orig.id].concat(above.slice(0, 4), below).sort((x, y) => x - y)]);
        clean();
        STORE = decoys.slice();
        res = await post(W7, 'Ella', A, {week: 7});
        const near = above.slice(0, 5).concat(below).sort((x, y) => x - y);
        assert.deepStrictEqual(res.out.week, {
          index: 7,
          counted: true,
          improved: true,
          best: t,
          place: 1,
          of: 1,
        });
        assert.deepStrictEqual(fetched(), [near, near]);
        // A stored tape that cannot be read (not JSON, or no tape the server
        // would ride) is passed over: the others near it still count.
        const unreadable = [
          Object.assign(stored('Ben', A, {time_ms: t + 1}), {data: '{nope'}),
          Object.assign(
              stored('Ben', A, {time_ms: t - 1}), {data: zipped({n: 0})}),
        ];
        clean();
        STORE = unreadable.concat(stored('Cleo', A, {time_ms: t + 2}));
        res = await post(W7, 'Ella', A, {week: 7});
        refused(res, 'a copy beside unreadable tapes');
        clean();
        STORE = unreadable.slice();
        res = await post(W7, 'Ella', A, {week: 7});
        assert.deepStrictEqual(
            res.out.week,
            {index: 7, counted: true, improved: true, best: t, place: 1, of: 1},
            'only unreadable tapes near it');
        assert.strictEqual(tapeCalls().length, 2);
        // The same tape stored more than 1 s off, or with another bike, weather
        // or print: not looked at.
        for (const o
                 of [{time_ms: t + 1001}, {time_ms: t - 1001}, {bike: 'corsa'},
                     {weather: 'wet'}, {track_hash: PRINT.kesselberg}]) {
          clean();
          STORE = [stored('Ben', A, o)];
          res = await post(W7, 'Ella', A, {week: 7});
          assert.strictEqual(res.out.week.counted, true, JSON.stringify(o));
          assert.deepStrictEqual(tapeCalls(), [], JSON.stringify(o));
        }
        assert.deepStrictEqual(said, []);
      },
  // On the keys with LENKHILFE (flags: leanAssist, neither analog bit) the
  // physics rides only the steer key's direction (js/input.js leanAssist:
  // Math.sign); its size is read only in a slide, and any size from 0.5 up
  // rides as 1 there too. So a copier who scales every key press of another's
  // tape to 0.5 rides it again to the very ms, and that is still a copy, either
  // way round. Another rider's own ride on the keys at nearly the same ms is
  // not.
  'copy on the keys with LENKHILFE: the steer keys scaled to 0.5 ride the same ride and are a copy; another keyed ride is not':
      async () => {
        const {KA, KB} = recKeys();
        const t = msOf(KA);
        const COPY = {index: 7, counted: false, reason: 'copy'};
        const half = (c) => {
          for (let i = 1; i < c[0].length; i += 2) {
            if (c[0][i] !== 0) c[0][i] = Math.sign(c[0][i]) * 0.5;
          }
        };
        assert(
            KA.packed.ch[0].some((v, i) => i % 2 === 1 && Math.abs(v) === 1) &&
                KA.packed.ch[6].some(
                    (v, i) =>
                        i % 2 === 1 && v === AX.packFlags({leanAssist: true})),
            'KA is no keyed LENKHILFE tape');
        clean();
        STORE = [stored('Ben', KA)];
        let res = await post(W7, 'Ella', shift(KA, half), {week: 7});
        assert.strictEqual(
            ridesTo(shift(KA, half)), t, 'the halved keys ride another ride');
        refused(res, 'the halved keys handed in');
        assert.deepStrictEqual(weekCalls(), []);
        clean();
        STORE = [stored('Ben', shift(KA, half))];
        res = await post(W7, 'Ella', KA, {week: 7});
        refused(res, 'the halved keys stored');
        assert.deepStrictEqual(weekCalls(), []);
        // His own halved keys from before the week: no copy for the board (his
        // own), a copy for the week.
        clean();
        STORE = [stored(
            'Ella', shift(KA, half), {created_at: '2027-01-31T22:00:00.000Z'})];
        res = await post(W7, 'Ella', KA, {week: 7});
        assert(res.out.ok && res.out.kept, res.text);
        assert.deepStrictEqual(
            res.out.week, COPY, 'his own halved keys from before the week');
        clean();
        STORE = [stored('Ben', KB, {time_ms: t})];
        res = await post(W7, 'Ella', KA, {week: 7});
        assert.deepStrictEqual(
            res.out.week,
            {index: 7, counted: true, improved: true, best: t, place: 1, of: 1},
            'another keyed ride');
        assert.strictEqual(tapeCalls().length, 2);
        assert.deepStrictEqual(said, []);
      },
  'off and error: the week\'s RPC at 404 is off, at 500 an error, the copy check failing an error (said, the board\'s too); the run answered and kept':
      async () => {
        const {A, B} = rec();
        // A 404 is 'off' only from the week's own RPC.
        for (const [fail, reason, warned] of [
                 [{apex_challenge_submit: 404}, 'off', 0],
                 [{apex_challenge_submit: 500}, 'error', 1],
                 [{tapes: 500}, 'error', 2], [{runs: 500}, 'error', 2],
                 [{tapes: 404}, 'error', 2]]) {
          // A ride near it: the tapes are asked for.
          clean();
          FAIL = fail;
          STORE = [stored('Ben', B, {time_ms: msOf(A) + 300})];
          const res = await post(W7, 'Ella', A, {week: 7});
          const w = JSON.stringify(fail);
          assert(
              res.out.ok === true && res.out.kept === true, w + ' ' + res.text);
          assert.deepStrictEqual(keys(res.out), NINE_WEEK, w);
          assert.deepStrictEqual(
              res.out.week, {index: 7, counted: false, reason}, w);
          assert.strictEqual(rpcCalls('apex_submit').length, 1, w);
          assert.strictEqual(said.length, warned, w + ': ' + said.join(' | '));
          assert(said.every((s) => /^warn: /.test(s)), said.join(' | '));
          if (!fail.apex_challenge_submit) {
            assert.deepStrictEqual(weekCalls(), [], w);
          }
        }
      },
  'no week, no change: without an integer week the 9 keys, nothing of the week asked (only the board\'s copy check)':
      async () => {
        const {A} = rec();
        for (const o
                 of [{}, {week: '7'}, {week: 7.5}, {week: null}, {week: [7]},
                     {week: true}]) {
          // A copy for the week there to find, were it looked for; his own:
          // none for the board.
          clean();
          STORE = [stored('Ella', A, {created_at: '2027-01-31T22:00:00.000Z'})];
          const res = await post(W7, 'Ella', A, o);
          const w = JSON.stringify(o);
          assert(res.out.ok && res.out.kept, w + ' ' + res.text);
          assert.deepStrictEqual(keys(res.out), NINE, w);
          assert.deepStrictEqual(weekCalls(), [], w);
          assert.deepStrictEqual(
              copyCalls().map((c) => c.q), boardQuery('pass', msOf(A), ID.Ella),
              w);
          assert.deepStrictEqual(tapeCalls(), [], w);
        }
      },
  'a circuit lap counts though it is no best: kept false, the chain, the week; apex_submit not asked, the week\'s RPC once; a copied lap is a copy':
      async () => {
        const {L} = rec();
        // KW 53, week 2: Capo Vento, the Corsa, evening sun.
        const W2 = '2026-12-28T12:00:00Z';
        const lap = {
          track: 'capovento',
          bike: 'corsa',
          lap: 1,
          chain: null,
          best: false,
          week: 2,
        };
        clean();
        let res = await post(W2, 'Ella', L, lap);
        const t = Math.round(res.out.time * 1000);
        assert.deepStrictEqual(
            keys(res.out), ['at', 'chain', 'kept', 'ok', 'time', 'week']);
        assert.strictEqual(res.out.ok, true);
        assert.strictEqual(res.out.kept, false);
        assert(
            typeof res.out.chain === 'string' && Number.isInteger(res.out.at),
            res.text);
        assert.deepStrictEqual(res.out.week, {
          index: 2,
          counted: true,
          improved: true,
          best: t,
          place: 1,
          of: 1,
        });
        assert.strictEqual(rpcCalls('apex_submit').length, 0);
        assert.strictEqual(rpcCalls('apex_challenge_submit').length, 1);
        assert.deepStrictEqual(rpcCalls('apex_challenge_submit')[0].body, {
          p_week: 2,
          p_player: ID.Ella,
          p_track: 'capovento',
          p_bike: 'corsa',
          p_weather: 'dry',
          p_level: 'pro',
          p_device: 'keys',
          p_steer_assist: false,
          p_time_ms: t,
        });
        assert.deepStrictEqual(
            copyCalls().map((c) => c.q),
            copyQuery('capovento', t, ID.Ella, '2026-12-27T23:00:00.000Z'));
        // The same lap as a best: kept, and the week's RPC gets what
        // apex_submit gets.
        clean();
        res = await post(W2, 'Ella', L, Object.assign({}, lap, {best: true}));
        assert.deepStrictEqual(
            keys(res.out), NINE.concat('at', 'chain', 'week').sort());
        assert.strictEqual(res.out.kept, true);
        assert.strictEqual(res.out.week.counted, true);
        const wk = rpcCalls('apex_challenge_submit')[0].body;
        const run = rpcCalls('apex_submit')[0].body;
        assert.deepStrictEqual(
            [
              wk.p_level,
              wk.p_device,
              wk.p_steer_assist,
              wk.p_weather,
              wk.p_time_ms,
            ],
            [
              run.p_level,
              run.p_device,
              run.p_steer_assist,
              run.p_weather,
              run.p_time_ms,
            ]);
        // A lap without week: as ever.
        clean();
        res = await post(
            W2, 'Ella', L, Object.assign({}, lap, {week: undefined}));
        assert.deepStrictEqual(
            keys(res.out), ['at', 'chain', 'kept', 'ok', 'time']);
        assert.deepStrictEqual(weekCalls(), []);
        assert.deepStrictEqual(copyCalls(), []);
        // Ben's lap stored, Ella hands it in with other inputs after the line
        // (never ridden: verifyLap stops there): a copy on a circuit too.
        clean();
        STORE = [stored('Ben', L, {
          track: 'capovento',
          track_hash: PRINT.capovento,
          bike: 'corsa',
          time_ms: t,
          created_at: '2026-12-28T08:00:00.000Z',
        })];
        res = await post(W2, 'Ella', shift(L, padOther), lap);
        assert.strictEqual(Math.round(res.out.time * 1000), t);
        assert.strictEqual(res.out.kept, false);
        assert(typeof res.out.chain === 'string', res.text);
        assert.deepStrictEqual(
            res.out.week, {index: 2, counted: false, reason: 'copy'});
        assert.deepStrictEqual(weekCalls(), []);
        assert.strictEqual(tapeCalls().length, 1);
      },
  'retry: the same body again asks the week\'s RPC again, not improved; places come from it':
      async () => {
        const {A, B} = rec();
        const t = msOf(A);
        clean();
        const one = await post(W7, 'Ella', A, {week: 7});
        assert.deepStrictEqual(one.out.week, {
          index: 7,
          counted: true,
          improved: true,
          best: t,
          place: 1,
          of: 1,
        });
        // His own run of this week is stored now: not a copy of it.
        const again = await post(W7, 'Ella', A, {week: 7});
        assert.deepStrictEqual(again.out.week, {
          index: 7,
          counted: true,
          improved: false,
          best: t,
          place: 1,
          of: 1,
        });
        assert.strictEqual(again.out.improved, false);
        // Ella's stored ride is near: looked at, no copy.
        const ben = await post(W7, 'Ben', B, {week: 7});
        assert.deepStrictEqual(ben.out.week, {
          index: 7,
          counted: true,
          improved: true,
          best: msOf(B),
          place: 1,
          of: 2,
        });
        assert(msOf(B) < t);
        const third = await post(W7, 'Ella', A, {week: 7});
        assert.deepStrictEqual(third.out.week, {
          index: 7,
          counted: true,
          improved: false,
          best: t,
          place: 2,
          of: 2,
        });
        // Four tape calls: the board's look and the week's, for Ben and Ella's
        // third.
        assert.strictEqual(rpcCalls('apex_challenge_submit').length, 4);
        assert.strictEqual(tapeCalls().length, 4);
        assert.deepStrictEqual(said, []);
      },
  'headers, method, secrets: no-store with player, public without; POST 405; no secret and no player id in any answer':
      async () => {
        clean();
        WEEKS[4] = NAMES.map((n, k) => row(n, 80000 + k * 1000));
        WEEKS[3] = WEEKS[4];
        WINS = [{player_id: ID.Anna, wins: 2, last_week: 3}];
        const at = '2027-01-12T12:00:00Z';
        assert.strictEqual(
            (await ask(at, {player: ID.Cleo})).headers['Cache-Control'],
            'no-store');
        assert.strictEqual(
            (await ask(at, {})).headers['Cache-Control'],
            'public, s-maxage=10');
        FAIL.apex_challenge_board = 404;
        assert.strictEqual(
            (await ask(at, {player: ID.Cleo})).headers['Cache-Control'],
            'no-store');
        assert.strictEqual(
            (await ask(at, {})).headers['Cache-Control'],
            'public, s-maxage=10');
        FAIL = {};
        for (const m of ['POST', 'PUT', 'DELETE']) {
          const r = await ask(at, {player: ID.Cleo}, m);
          assert.strictEqual(r.statusCode, 405, m);
        }
        const text = ANSWERS.join('\n');
        assert(ANSWERS.length > 30, ANSWERS.length + ' answers');
        assert(!/secret/i.test(text), 'the word secret in an answer');
        assert(!/player_id/.test(text), 'player_id in an answer');
        for (const id of ALL_IDS) {
          assert(
              !text.includes(id) && !text.includes(id.toUpperCase()),
              'a player id in an answer');
        }
      },
  // After the secrets case: an answer of /api/ranks has the players' public ids
  // as its keys.
  'wins on boards and ranks: only a winner\'s row and entry have wins (and lastWin); the wins failing or not there change nothing else':
      async () => {
        const brow = (place, who, bike, o) => Object.assign(
            {
              rank: place,
              run_id: 100 + place,
              player_id: ID[who],
              name: who,
              bike,
              level: 'pro',
              elec: null,
              time_ms: 70000 + place * 123,
              created_at: '2027-01-1' + place + 'T10:00:00+00:00',
              weather: 'dry',
              device: 'keys',
              steer_assist: false,
            },
            o);
        const board = [
          brow(1, 'Anna', 'corsa'),
          brow(2, 'Ben', 'strada', {weather: 'wet'}),
          brow(3, 'Anna', 'saetta'),
          brow(4, 'Cleo', 'duetto', {device: 'pad', steer_assist: true}),
        ];
        // The board's rows and the ranks' players as they were before the wins.
        const ROWS = board.map((r) => ({
                                 place: r.rank,
                                 runId: r.run_id,
                                 name: r.name,
                                 me: false,
                                 bike: r.bike,
                                 weather: r.weather,
                                 device: r.device,
                                 steerAssist: r.steer_assist,
                                 level: r.level,
                                 elec: r.elec,
                                 time: r.time_ms / 1000,
                                 when: r.created_at,
                                 badge: BADGE(r.name),
                               }));
        const ANNA = {
          name: 'Anna',
          badge: 'expert',
          tiers: Object.fromEntries(RUNS.map((r) => [r.track, 'g'])),
          bests: Object.fromEntries(
              RUNS.map((r) => [r.track, {[r.bike]: r.time_ms / 1000}])),
        };
        const PLAYERS = {
          [ID.Anna]: ANNA,
          [ID.Ben]: {name: 'Ben', badge: 'beginner', tiers: {}, bests: {}},
          [ID.Cleo]: {name: 'Cleo', badge: 'beginner', tiers: {}, bests: {}},
        };
        const get = async (at, m, name, query) => {
          C().now = () => Date.parse(at);
          const res = resOf();
          await mod(m, name)({method: 'GET', query, headers: {}}, res);
          assert.deepStrictEqual(
              wrong, [], 'a request the made-up database does not model');
          assert.strictEqual(
              res.statusCode, 200, res.text + ' ' + said.join(' | '));
          return res.out;
        };
        const rows = async (at) => (await get(at, boardMod, 'api/board.js', {
                                     track: 'pass',
                                     bike: 'all',
                                   })).rows;
        const players = async (at) =>
            (await get(at, ranksMod, 'api/ranks.js', {
              ids: [ID.Anna, ID.Ben, ID.Cleo].join(','),
            })).players;
        const at = '2027-01-12T12:00:00Z';  // (index 4)
        clean();
        BOARD = board;
        WINS = [{player_id: ID.Anna, wins: 2, last_week: 5}];
        assert.deepStrictEqual(
            await rows(at),
            ROWS.map(
                (r) =>
                    (r.name === 'Anna' ? Object.assign({}, r, {wins: 2}) : r)));
        assert.deepStrictEqual(
            await players(at),
            Object.assign(
                {}, PLAYERS,
                {[ID.Anna]: Object.assign({}, ANNA, {wins: 2, lastWin: 5})}));
        assert.deepStrictEqual(winsCalls().map((c) => c.body), [{p_before: 4}]);
        assert.deepStrictEqual(said, []);
        // The wins RPC failing: rows and players exactly as before.
        clean();
        BOARD = board;
        FAIL.apex_challenge_wins = 500;
        assert.deepStrictEqual(await rows(at), ROWS);
        assert.deepStrictEqual(await players(at), PLAYERS);
        // The SQL not run yet: as today, one wins call for four asks (the 404
        // remembered), said once.
        clean();
        BOARD = board;
        FAIL.apex_challenge_wins = 404;
        for (let i = 0; i < 2; i++) {
          assert.deepStrictEqual(await rows(at), ROWS);
          assert.deepStrictEqual(await players(at), PLAYERS);
        }
        assert.strictEqual(winsCalls().length, 1);
        assert.strictEqual(said.length, 1, said.join(' | '));
        // A test week: no wins asked.
        clean();
        BOARD = board;
        WINS = [{player_id: ID.Anna, wins: 2, last_week: 5}];
        assert.deepStrictEqual(await rows('2026-12-07T12:00:00Z'), ROWS);
        assert.deepStrictEqual(await players('2026-12-07T12:00:00Z'), PLAYERS);
        // Week 0: none finished yet, no wins asked.
        assert.deepStrictEqual(await rows('2026-12-17T12:00:00Z'), ROWS);
        assert.deepStrictEqual(await players('2026-12-17T12:00:00Z'), PLAYERS);
        assert.deepStrictEqual(winsCalls(), []);
      },
  'vercel.json makes it a function with the road files (8 in all); the lobby test server answers it 503':
      async () => {
        const v =
            JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
        assert.deepStrictEqual(
            v.functions['api/challenge.js'],
            {includeFiles: 'tracks/*.road.js'});
        assert.strictEqual(Object.keys(v.functions).length, 8);
        const py =
            fs.readFileSync(path.join(ROOT, 'tools', 'lobbyserve.py'), 'utf8');
        assert(
            /if p == '\/api\/challenge': return self\.j\(503,/.test(py),
            'tools/lobbyserve.py has no 503 for /api/challenge');
      },
};
(async () => {
  for (const [n, f] of Object.entries(T)) {
    try {
      await f();
      print('ok   ' + n);
    } catch (e) {
      bad++;
      print('FAIL ' + n + ': ' + e.message);
    }
  }
  print(bad ? bad + ' failed' : 'all passed');
  process.exit(bad ? 1 : 0);
})();
