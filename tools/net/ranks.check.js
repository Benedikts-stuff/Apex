/**
 * @fileoverview Check of the online ranks (Design G), the lobby proof and the
 * record crown, against a made-up database. Runs in Node, no browser, no
 * database:
 *
 *     node tools/net/ranks.check.js    exits with 1 if any test fails
 *
 * A rider's rank comes from the server only: his verified runs (only
 * apex_submit writes runs, after the server rode the tape again), the best
 * tier on each track over every bike and weather (js/medals.js), counted only
 * on a track as it is now (its print) and only for the game's bikes.
 *
 * Checked here:
 * - api/_lib.js standing(): tiers, rank, bests; older prints and unknown bikes
 *   left out; every run counts (VOLL (easy) and sport, the LENKHILFE, the pad,
 *   the wet); as many players a request as fit in PostgREST's 1000 rows, from
 *   the counts of tracks and bikes; the 60 s cache and forget().
 * - GET /api/ranks: anything in the browser's ids that is not an id is dropped
 *   and never put in a request; 8 ids at the most; an id again takes no place;
 *   the names come from players.
 * - The badge on every board row: null when the lookup fails, the board
 *   answers all the same; two boards within 60 s ask the runs once.
 * - POST /api/run forgets the rider whose run it kept.
 * - The lobby's proof (api/ranks.js with code and pf): proven true only for
 *   the HMAC a rider's browser makes from his own secret for that lobby code,
 *   his id and the server's day (or the day before or after). False for
 *   another code, two days off, a proof from another secret under his id (an
 *   id and a name copied into localStorage), another rider's proof, a made-up
 *   or malformed pf. A code that is no lobby code: false for all. No code: no
 *   proven field, the answer as before. Each pf goes with its id by position:
 *   a pair whose id is no id goes with its pf, an id again keeps its first
 *   pair. The secret's hash never leaves the server (no answer, no log).
 * - The record crown (api/_records.js): the record over every bike and
 *   weather and the wet record on a track as it is now (a tie goes to the
 *   earlier run; kept 10 s, a failure not); the board's rec (on a bike's board
 *   too; the wet record's name from players when it is not among the rows;
 *   none when the records fail); /api/ranks' crown with a track.
 *
 * The made-up database is strict: select and eq. / neq. / in.(..) on the
 * table's columns, applied to its rows; any other parameter, operator or
 * column throws. So a filter the server adds is either applied (and the
 * fixtures say whether it drops a run that counts) or fails the check.
 */
'use strict';
const assert = require('node:assert');
const crypto = require('crypto');
// A database made up here: see global.fetch below.
process.env.APEX_SUPABASE_URL = 'http://db.test';
process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';
const lib = require('../../api/_lib.js');
const {AX, sha} = lib;
const need = (m) => {
  try {
    return {api: require(m)};
  } catch (e) {
    return {why: e.message.split('\n')[0]};
  }
};
const ranksMod = need('../../api/ranks.js');
const boardApi = require('../../api/board.js');
const runApi = require('../../api/run.js');
require('../../js/ai.js');
Math.random = AX.RNG(12345);
// Only there if api/_lib.js loads js/medals.js: this check does not load it
// itself.
const M = AX.Medals;
const IS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Every track as it is now, and an id per player.
const TRACKS = AX.TRACK_ORDER.filter((id) => AX.TRACKS[id]);
const PRINT = Object.fromEntries(TRACKS.map((id) => [id, lib.track(id).hash]));
const BIKES = Object.keys(AX.BIKES);
const LAST_BIKE = BIKES[BIKES.length - 1];
// Letters in it, so the same id in capitals is another string.
const uid = (n) => 'abcdef00-0000-4000-8000-' + String(n).padStart(12, '0');
const GOLD = uid(1);
const MIXED = uid(2);
const STALE = uid(3);
const NONE = uid(4);
const INTER = uid(5);
const AIDS = uid(6);
const RUNNER = uid(77);
const NOBODY = uid(999);
const HEAVY = Array.from({length: 15}, (_, i) => uid(101 + i));
const SECRET = 'a-secret-of-twenty-chars';
// A secret per player, 48 hex as api/player.js makes them; the table holds
// only its hash (players.secret_hash).
const hex48 = (s) => crypto.createHash('sha256')
                         .update('apex-check:' + s)
                         .digest('hex')
                         .slice(0, 48);
const PLAYERS = {
  [GOLD]: {name: 'Goldie'},
  [MIXED]: {name: 'Mixed'},
  [STALE]: {name: 'Stale'},
  [NONE]: {name: 'Newbie'},
  [INTER]: {name: 'Inter'},
  [AIDS]: {name: 'Assist'},
  [RUNNER]: {name: 'Kollege'},
};
HEAVY.forEach((id, i) => {
  PLAYERS[id] = {name: 'Heavy' + (i + 1)};
});
const SECRETS = Object.fromEntries(
    Object.keys(PLAYERS).map((id) => [id, id === RUNNER ? SECRET : hex48(id)]));
for (const id in PLAYERS) {
  PLAYERS[id].secret_hash = sha(SECRETS[id]);
}

// The lobby proof as the spec has it (written here from the spec, not taken
// from api/ranks.js): the first 32 hex of HMAC-SHA256, keyed with the secret's
// SHA-256 as hex text, of 'apex-lobby|' + code + '|' + id + '|' + day, where
// day = whole days since 1970 (UTC).
// NOW: the server's clock in these tests, half a minute before a midnight.
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 13, 23, 59, 30);
const D = Math.floor(NOW / DAY);
const pfOf = (secret, code, id, d) =>
    crypto.createHmac('sha256', sha(secret))
        .update('apex-lobby|' + code + '|' + id + '|' + d)
        .digest('hex')
        .slice(0, 32);

// The runs in the made-up table (time_ms as stored: whole ms).
// at(track, bike, tier, ds): just inside that tier (ds -0.05 s), or past
// Bronze (tier 'b', ds +1). A run is on pro, the keys, without the LENKHILFE,
// dry, unless it says otherwise.
const RUNS = [];
const EXPECT = {};
const at = (track, bike, k, ds) =>
    Math.round((M.times(bike, track)[k] + ds) * 1000);
const run = (pid, track, bike, ms, o) => RUNS.push(Object.assign(
    {
      player_id: pid,
      track,
      track_hash: PRINT[track],
      bike,
      time_ms: ms,
      weather: 'dry',
      level: 'pro',
      device: 'keys',
      steer_assist: false,
    },
    o));
if (M) {
  // A gold on 5 tracks and nothing else: expert.
  const G = {
    pass: 'corsa',
    waldring: 'strada',
    waldmoto: 'supermoto',
    capovento: 'tempesta',
    mesaroja: 'fumo',
  };
  const gb = {};
  for (const [tr, bike] of Object.entries(G)) {
    const ms = at(tr, bike, 'g', -0.05);
    run(GOLD, tr, bike, ms);
    gb[tr] = {[bike]: ms / 1000};
  }
  EXPECT.gold = {
    badge: 'expert',
    tiers: {
      pass: 'g',
      waldring: 'g',
      waldmoto: 'g',
      capovento: 'g',
      mesaroja: 'g',
    },
    bests: gb,
  };
  // The best per track and bike over both weathers, a time without a tier in
  // the bests as well; silver on one track, bronze on another.
  const pcb = at('pass', 'corsa', 'b', -0.05);
  const pcs = at('pass', 'corsa', 's', -0.05);
  const psx = at('pass', 'strada', 'b', 1);
  const ktb = at('kesselberg', 'terra', 'b', -0.05);
  run(MIXED, 'pass', 'corsa', pcb);
  run(MIXED, 'pass', 'corsa', pcs, {weather: 'wet'});
  run(MIXED, 'pass', 'strada', psx);
  run(MIXED, 'kesselberg', 'terra', ktb, {weather: 'wet'});
  EXPECT.mixed = {
    badge: 'beginner',
    tiers: {pass: 's', kesselberg: 'b'},
    bests: {
      pass: {corsa: pcs / 1000, strada: psx / 1000},
      kesselberg: {terra: ktb / 1000},
    },
  };
  // Alien times, but none that counts: an older print of the Pass, a bike the
  // game does not have, Capo Vento with Mesa Roja's print.
  run(STALE, 'pass', 'corsa', at('pass', 'corsa', 'a', -1),
      {track_hash: 'feedfacefeedface'});
  run(STALE, 'waldring', 'zz', 30000);
  run(STALE, 'capovento', 'corsa', at('capovento', 'corsa', 'a', -1),
      {track_hash: PRINT.mesaroja});
  // Silver on 4 tracks: intermediate.
  for (const [tr, bike] of [
           ['pass', 'corsa'], ['kesselberg', 'strada'], ['oberjoch', 'terra'],
           ['waldring', 'fumo']]) {
    run(INTER, tr, bike, at(tr, bike, 's', -0.05));
  }
  // Every kind of run counts: a gold on VOLL (easy), on sport, with the
  // LENKHILFE, with the pad, and on Mesa Roja one reached only in the wet, on
  // easy, with the pad and the LENKHILFE (his dry run there on pro is a
  // bronze). Gold on 5 tracks: expert. Leave out a run of any of those kinds
  // and he is not.
  const ab = {};
  for (const [tr, bike, o] of [
           ['pass', 'corsa', {level: 'easy'}],
           ['waldring', 'strada', {level: 'sport'}],
           ['waldmoto', 'supermoto', {steer_assist: true}],
           ['capovento', 'tempesta', {device: 'pad'}], [
             'mesaroja',
             'fumo',
             {weather: 'wet', level: 'easy', device: 'pad', steer_assist: true},
           ]]) {
    const ms = at(tr, bike, 'g', -0.05);
    run(AIDS, tr, bike, ms, o);
    ab[tr] = {[bike]: ms / 1000};
  }
  const mcb = at('mesaroja', 'corsa', 'b', -0.05);
  run(AIDS, 'mesaroja', 'corsa', mcb);
  ab.mesaroja.corsa = mcb / 1000;
  EXPECT.aids = {
    badge: 'expert',
    tiers: {
      pass: 'g',
      waldring: 'g',
      waldmoto: 'g',
      capovento: 'g',
      mesaroja: 'g',
    },
    bests: ab,
  };
  // 15 players with every run there can be on the current prints (7 tracks x
  // 9 bikes x 2 weathers = 126): bronze, and alien on the last three tracks
  // with the last bike in the wet. Those are each player's last rows, the ones
  // a cut at 1000 rows loses first.
  for (const id of HEAVY) {
    for (const tr of TRACKS) {
      for (const bike of BIKES) {
        for (const w of ['dry', 'wet']) {
          const alien = ['mesaroja', 'kesselberg', 'oberjoch'].includes(tr) &&
              bike === LAST_BIKE && w === 'wet';
          run(id, tr, bike,
              alien ? at(tr, bike, 'a', -0.5) : at(tr, bike, 'b', -0.05),
              {weather: w});
        }
      }
    }
  }
}
const NEWBIE = {
  badge: 'beginner',
  tiers: {},
  bests: {},
};

// The made-up database, strict: PostgREST's select and its eq. / neq. /
// in.(..) filters on a column of the table, applied to the rows; any other
// parameter, operator or column throws. At most 1000 rows an answer, cut there
// without a word, like Supabase.
let calls = [];
let boardRows = [];
let LAX = false;
let FAIL_RUNS = false;
let cut = false;
const params = (q) => {
  const o = {};
  for (const kv of (q.split('?')[1] || '').split('&')) {
    const i = kv.indexOf('=');
    if (i > 0) o[kv.slice(0, i)] = kv.slice(i + 1);
  }
  return o;
};
const listOf = (v) => {
  const m = /^in\.\((.*)\)$/.exec(v || '');
  return m                  ? m[1].split(',').filter((x) => x !== '') :
      /^eq\./.test(v || '') ? [v.slice(3)] :
                              null;
};
const idsIn = (q, key) => listOf(params(q)[key]) || [];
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
};
// Answers query q on the rows of table name the way PostgREST would, or
// throws for anything not modelled.
function table(name, q, rows) {
  const cols = COLS[name];
  const no = (kv) => {
    throw new Error(
        'the made-up database does not model ' + name + '?..' + kv + ' (in ' +
        q + ')');
  };
  let sel = null;
  let order = false;
  let lim = null;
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
    // The records' order (api/_records.js), and that one only.
    if (name === 'runs' && k === 'order' &&
        v === 'time_ms.asc,created_at.asc') {
      order = true;
      continue;
    }
    // A limit only with an order: one row.
    if (name === 'runs' && k === 'limit' && v === '1' && /[?&]order=/.test(q)) {
      lim = 1;
      continue;
    }
    const m = /^(eq|neq|in)\.(.*)$/.exec(v);
    if (!cols.includes(k) || !m) no(kv);
    const list = m[1] === 'in' ?
        ((/^\((.*)\)$/.exec(m[2]) || no(kv))[1]).split(',') :
        [m[2]];
    // LAX: a database that hands back every print as well.
    if (LAX && name === 'runs' && k === 'track_hash') continue;
    rows = rows.filter((r) => (m[1] === 'neq') !== list.includes(String(r[k])));
  }
  if (order) {
    rows = rows.slice().sort(
        (a, b) => a.time_ms - b.time_ms ||
            String(a.created_at || '')
                .localeCompare(String(b.created_at || '')));
  }
  if (lim) rows = rows.slice(0, lim);
  return sel ? rows.map(
                   (r) => Object.fromEntries(
                       sel.map((c) => [c, r[c] === undefined ? null : r[c]]))) :
               rows;
}
global.fetch = async (url, o) => {
  const q = String(url).replace('http://db.test/rest/v1/', '');
  const body = o && o.body ? JSON.parse(o.body) : null;
  calls.push({q, body});
  const ok = (ans) =>
      ({ok: true, status: 200, text: async () => JSON.stringify(ans)});
  // POST /api/run's copy check (api/_copy.js): no stored run near it here;
  // tools/net/copy.check.js checks it.
  if (q.startsWith('runs?select=id&') && q.includes('&time_ms=gte.')) {
    return ok([]);
  }
  if (q.startsWith('runs?')) {
    if (FAIL_RUNS) {
      return {ok: false, status: 500, text: async () => '{"message":"boom"}'};
    }
    let rows = table('runs', q, RUNS);
    // Supabase cuts there without a word.
    if (rows.length > 1000) {
      cut = true;
      rows = rows.slice(0, 1000);
    }
    return ok(rows);
  }
  if (q.startsWith('players?')) {
    return ok(table(
        'players', q,
        Object.entries(PLAYERS).map(([id, p]) => Object.assign({id}, p))));
  }
  if (q === 'rpc/apex_hit') return ok(true);
  if (q === 'rpc/apex_submit') {
    return ok([{o_run_id: 7, o_improved: true, o_best_ms: body.p_time_ms}]);
  }
  if (q === 'rpc/apex_rank') {
    return ok([{rank: 3, total: 9, run_id: 5, time_ms: 70000}]);
  }
  if (q === 'rpc/apex_board') return ok(boardRows);
  return ok(null);
};
// The standings' requests; the records' (with an order) are recCalls.
const runsCalls = () =>
    calls.filter((c) => c.q.startsWith('runs?') && !c.q.includes('&order='));
const recCalls = () =>
    calls.filter((c) => c.q.startsWith('runs?') && c.q.includes('&order='));
const hashCalls = () => calls.filter(
    (c) => c.q.startsWith('players?') && c.q.includes('secret_hash'));
// The players of the 11-bike case.
const MANY = Array.from({length: 7}, (_, i) => uid(301 + i));
const ALL =
    [GOLD, MIXED, STALE, NONE, INTER, AIDS, RUNNER, NOBODY, ...HEAVY, ...MANY];
const Rec = require('../../api/_records.js');
const clean = () => {
  Rec.forget();
  if (typeof lib.forget === 'function') {
    for (const id of ALL) {
      lib.forget(id);
    }
  }
  calls = [];
  LAX = false;
  FAIL_RUNS = false;
  cut = false;
};
const resOf = () => ({
  headers: {},
  setHeader(k, v) {
    this.headers[k] = v;
  },
  end(t) {
    this.out = JSON.parse(t);
  },
});
async function call(api, method, query, body) {
  const res = resOf();
  await api({method, query, body, headers: {}}, res);
  return res;
}
const ranksApi = () => {
  assert(ranksMod.api, 'api/ranks.js: ' + ranksMod.why);
  return ranksMod.api;
};
const has = (f) => assert.strictEqual(
    typeof lib[f], 'function', 'api/_lib.js exports no ' + f + '()');
// GET /api/ranks with the server's clock at `now` (NOW unless given): the
// handler's now() is where a check puts in its own clock.
async function ask(query, now) {
  const api = ranksApi();
  assert.strictEqual(
      typeof api.now, 'function',
      'api/ranks.js has no now() to put a clock in');
  const was = api.now;
  api.now = () => (now == null ? NOW : now);
  try {
    return await call(api, 'GET', query);
  } finally {
    api.now = was;
  }
}
const proven = (res, id) => (res.out.players[id] || {}).proven;

// A run up the Pass on the keys, taped the way the game does (as in
// tools/net/version-device.check.js).
function record() {
  const H = 1 / 120;
  const tr = lib.track('pass');
  const t = tr.t;
  const b = new AX.Bike(
      AX.BIKES.corsa, t, {assist: AX.makeAssist('pro'), isPlayer: true});
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, 0.85, 3);
  ai.react = 0;
  const e0 = Object.assign({}, b.assist.elec);
  const snap = AX.snapBike(b);
  const inp = [];
  const fl = [];
  const st = [];
  const q = {};
  let time = null;
  for (let i = 0; i < 120 * 300 && time == null; i++) {
    const a = ai.update(H, [b], i * H);
    Object.assign(a, {analog: false, steerAnalog: false});
    AX.quantInput(a, q);
    b.step(H, q);
    inp.push(q.steer, q.throttle, q.brake, q.rearBrake, q.bodyX, q.bodyY);
    fl.push(AX.packFlags(q));
    if (i % 4 === 0) {
      for (const k of AX.TAPE_ST) {
        st.push(b[k] || 0);
      }
    }
    if (b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      time = b.time - (b.speed > 1 ? over / b.speed : 0);
    }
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

// A board row as apex_board gives it, and what api/board.js made of one
// before the ranks (every field but the badge stays so).
const brow = (place, pid, name, bike, o) => Object.assign(
    {
      rank: place,
      run_id: 100 + place,
      player_id: pid,
      name,
      bike,
      level: 'pro',
      elec: null,
      time_ms: 70000 + place * 123,
      created_at: '2026-12-1' + (place % 10),
      weather: 'dry',
      device: 'keys',
    },
    o);
const before = (r, player) => ({
  place: r.rank,
  runId: r.run_id,
  name: r.name,
  me: r.player_id === player,
  bike: r.bike,
  weather: r.weather || 'dry',
  device: r.device || 'keys',
  steerAssist: r.steer_assist == null ? null : !!r.steer_assist,
  level: r.level,
  elec: r.elec,
  time: r.time_ms / 1000,
  when: r.created_at,
});
const BOARD = [
  brow(1, GOLD, 'Goldie', 'corsa'),
  brow(2, HEAVY[0], 'Heavy1', 'tempesta'),
  brow(3, INTER, 'Inter', 'strada'),
  brow(4, MIXED, 'Mixed', 'corsa', {weather: 'wet'}),
  brow(5, GOLD, 'Goldie', 'strada'),
  brow(6, NONE, 'Newbie', 'duetto', {device: 'pad', steer_assist: true}),
  brow(7, STALE, 'Stale', 'corsa', {steer_assist: false}),
];
const BADGES = [
  'expert',
  'alien',
  'intermediate',
  'beginner',
  'expert',
  'beginner',
  'beginner',
];

let bad = 0;
const T = {
  'api/_lib.js loads js/medals.js (AX.Medals on the server) and exports UUID':
      async () => {
        assert(
            M && typeof M.rank === 'function' && typeof M.tiers === 'function',
            'AX.Medals is not there');
        assert(lib.UUID instanceof RegExp, 'UUID is not exported');
        assert(
            lib.UUID.test(GOLD) && !lib.UUID.test('not-a-uuid') &&
            !lib.UUID.test(GOLD.toUpperCase()));
      },
  'the made-up database is strict: select and eq./neq./in. on a column applied; another operator, parameter or column throws':
      async () => {
        const q = (s) => lib.db(s);
        assert.strictEqual(
            (await q(
                 'runs?select=player_id,level&player_id=eq.' + AIDS +
                 '&level=eq.easy'))
                .length,
            2);
        assert.strictEqual(
            (await q(
                 'runs?select=player_id&player_id=eq.' + AIDS +
                 '&level=neq.easy'))
                .length,
            4);
        assert.strictEqual(
            (await q(
                 'runs?select=bike&player_id=in.(' + AIDS + ',' + GOLD +
                 ')&weather=eq.wet&device=eq.pad&steer_assist=eq.true'))
                .length,
            1);
        assert.deepStrictEqual(
            await q(
                'players?select=id,name&id=in.(' + GOLD + ',' + NOBODY + ')'),
            [{id: GOLD, name: 'Goldie'}]);
        for (const s
                 of ['runs?select=player_id&player_id=in.(' + GOLD +
                         ')&level=is.null',
                     'runs?select=player_id&player_id=in.(' + GOLD +
                         ')&order=time_ms',
                     'runs?select=player_id&limit=5',
                     'runs?select=player_id&player_id=in.(' + GOLD +
                         ')&time_ms=lt.70000',
                     'runs?select=nope&player_id=in.(' + GOLD + ')',
                     'runs?select=player_id&rider=eq.x',
                     'players?select=id&id=in.(' + GOLD + ')&limit=1',
                     'players?select=id,email&id=eq.' + GOLD,
                     'players?select=id&id=in.' + GOLD]) {
          await assert.rejects(q(s), /does not model/, s);
        }
      },
  'prints(): the current print of every track in AX.TRACK_ORDER, made once':
      async () => {
        has('prints');
        assert.deepStrictEqual(lib.prints(), PRINT);
        assert.strictEqual(Object.keys(PRINT).length, 7);
        assert.strictEqual(lib.prints(), lib.prints());
      },
  'standing: a gold on 5 tracks and nothing else is expert, the tiers those 5 tracks, the bests per track and bike':
      async () => {
        has('standing');
        clean();
        const S = await lib.standing([GOLD]);
        assert.deepStrictEqual(Object.keys(S), [GOLD]);
        assert.deepStrictEqual(S[GOLD], EXPECT.gold);
      },
  'standing: the best per track and bike over both weathers (a time without a tier too), the best tier per track':
      async () => {
        has('standing');
        clean();
        assert.deepStrictEqual(
            (await lib.standing([MIXED]))[MIXED], EXPECT.mixed);
        assert.deepStrictEqual(
            (await lib.standing([INTER]))[INTER].badge, 'intermediate');
      },
  'standing: every run counts - VOLL (easy) and sport, the LENKHILFE, the pad, a gold reached only in the wet on easy with the pad':
      async () => {
        has('standing');
        clean();
        assert.deepStrictEqual((await lib.standing([AIDS]))[AIDS], EXPECT.aids);
        clean();
        assert.deepStrictEqual(
            (await call(ranksApi(), 'GET', {ids: AIDS})).out,
            {players: {[AIDS]: Object.assign({name: 'Assist'}, EXPECT.aids)}});
      },
  'standing: an older print, an unknown bike, another track\'s print do not count (only fast runs there: a beginner)':
      async () => {
        has('standing');
        clean();
        assert.deepStrictEqual((await lib.standing([STALE]))[STALE], NEWBIE);
        // A database that hands back every print as well: the server still
        // counts only the current ones.
        clean();
        LAX = true;
        assert.deepStrictEqual((await lib.standing([STALE]))[STALE], NEWBIE);
      },
  'standing: a player without runs is a beginner; ids that are not ids are dropped and never asked for':
      async () => {
        has('standing');
        clean();
        const S = await lib.standing([
          'not-a-uuid',
          NONE,
          7,
          null,
          GOLD.toUpperCase(),
          GOLD + ')',
          NONE,
        ]);
        assert.deepStrictEqual(S, {[NONE]: NEWBIE});
        for (const c of runsCalls()) {
          assert(idsIn(c.q, 'player_id').every((id) => IS_ID.test(id)), c.q);
        }
        calls = [];
        assert.deepStrictEqual(await lib.standing([]), {});
        assert.deepStrictEqual(await lib.standing(), {});
        assert.deepStrictEqual(await lib.standing('x'), {});
        assert.strictEqual(calls.length, 0);
      },
  '15 players: 3 requests of 7 + 7 + 1, each with player_id=in.( and track_hash=in.( (the current prints); nothing cut at 1000 rows':
      async () => {
        has('standing');
        clean();
        const S = await lib.standing(HEAVY);
        const rc = runsCalls();
        assert.strictEqual(
            rc.length, 3, rc.map((c) => c.q.slice(0, 80)).join(' | '));
        assert.deepStrictEqual(
            rc.map((c) => idsIn(c.q, 'player_id').length).sort((a, b) => b - a),
            [7, 7, 1]);
        for (const c of rc) {
          assert(
              c.q.includes('player_id=in.(') && c.q.includes('track_hash=in.('),
              c.q);
          assert.deepStrictEqual(
              idsIn(c.q, 'track_hash').sort(), Object.values(PRINT).sort());
        }
        assert.deepStrictEqual(
            [].concat(...rc.map((c) => idsIn(c.q, 'player_id'))).sort(),
            HEAVY.slice().sort());
        assert(!cut, 'an answer came back cut at 1000 rows');
        for (const id of HEAVY) {
          assert.strictEqual(S[id].badge, 'alien', id);
        }
        assert.strictEqual(Object.keys(S[HEAVY[14]].bests).length, 7);
        assert.strictEqual(
            S[HEAVY[14]].bests.oberjoch[LAST_BIKE],
            at('oberjoch', LAST_BIKE, 'a', -0.5) / 1000);
      },
  'players a request from the counts: two more bikes (7 tracks x 11 bikes x 2 weathers = 154 runs a player) - 6 a request, nothing cut at 1000 rows':
      async () => {
        has('standing');
        clean();
        const n0 = RUNS.length;
        const extra = ['zzcheck1', 'zzcheck2'];
        try {
          // No par of their own: js/medals.js takes 75 s.
          for (const b of extra) {
            AX.BIKES[b] = Object.assign({}, AX.BIKES[LAST_BIKE], {id: b});
          }
          const bikes = Object.keys(AX.BIKES);
          const last = bikes[bikes.length - 1];
          for (const id of MANY) {
            for (const tr of TRACKS) {
              for (const bike of bikes) {
                for (const w of ['dry', 'wet']) {
                  const alien =
                      ['mesaroja', 'kesselberg', 'oberjoch'].includes(tr) &&
                      bike === last && w === 'wet';
                  run(id, tr, bike,
                      alien ? at(tr, bike, 'a', -0.5) :
                              at(tr, bike, 'b', -0.05),
                      {weather: w});
                }
              }
            }
          }
          const S = await lib.standing(MANY);
          const rc = runsCalls();
          assert.deepStrictEqual(
              rc.map((c) => idsIn(c.q, 'player_id').length)
                  .sort((a, b) => b - a),
              [6, 1],
              rc.map((c) => idsIn(c.q, 'player_id').length).join(' + '));
          assert(!cut, 'an answer came back cut at 1000 rows');
          for (const id of MANY) {
            assert.strictEqual(S[id].badge, 'alien', id);
          }
        } finally {
          for (const b of extra) {
            delete AX.BIKES[b];
          }
          RUNS.length = n0;
          clean();
        }
      },
  'the cache: again within 60 s no request; after forget(id) one; fresh always asks; after 60 s one':
      async () => {
        has('standing');
        has('forget');
        clean();
        await lib.standing([GOLD]);
        assert.strictEqual(runsCalls().length, 1);
        calls = [];
        const again = await lib.standing([GOLD]);
        assert.strictEqual(runsCalls().length, 0, 'asked again within 60 s');
        assert.deepStrictEqual(again[GOLD], EXPECT.gold);
        lib.forget(GOLD);
        calls = [];
        await lib.standing([GOLD]);
        assert.strictEqual(
            runsCalls().length, 1, 'not asked again after forget');
        calls = [];
        await lib.standing([GOLD], {fresh: true});
        await lib.standing([GOLD], {fresh: true});
        assert.strictEqual(runsCalls().length, 2, 'fresh did not ask');
        calls = [];
        await lib.standing([GOLD, MIXED]);
        assert.deepStrictEqual(
            runsCalls().map((c) => idsIn(c.q, 'player_id')), [[MIXED]],
            'only the one not kept is asked for');
        const now = Date.now;
        try {
          Date.now = () => now() + 59000;
          calls = [];
          await lib.standing([GOLD]);
          assert.strictEqual(runsCalls().length, 0, 'gone before 60 s');
          Date.now = () => now() + 61000;
          calls = [];
          await lib.standing([GOLD]);
          assert.strictEqual(runsCalls().length, 1, 'kept past 60 s');
        } finally {
          Date.now = now;
        }
      },
  'GET /api/ranks?ids=<a>,not-a-uuid,<b>: a and b with their names, nothing for the bad id (never in a request), no-store':
      async () => {
        clean();
        const res =
            await call(ranksApi(), 'GET', {ids: GOLD + ',not-a-uuid,' + MIXED});
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.headers['Cache-Control'], 'no-store');
        assert.deepStrictEqual(Object.keys(res.out), ['players']);
        assert.deepStrictEqual(
            Object.keys(res.out.players).sort(), [GOLD, MIXED].sort());
        assert.deepStrictEqual(
            res.out.players[GOLD],
            Object.assign({name: 'Goldie'}, EXPECT.gold));
        assert.deepStrictEqual(
            res.out.players[MIXED],
            Object.assign({name: 'Mixed'}, EXPECT.mixed));
        assert(
            calls.length && calls.every((c) => !c.q.includes('not-a-uuid')),
            'the bad id went into a request');
        const pq = calls.filter((c) => c.q.startsWith('players?'));
        assert.strictEqual(pq.length, 1);
        assert.deepStrictEqual(
            idsIn(pq[0].q, 'id').sort(), [GOLD, MIXED].sort());
        assert(!/secret/.test(pq[0].q), pq[0].q);
      },
  'GET /api/ranks: ids empty or missing is { players: {} } without a request':
      async () => {
        for (const query
                 of [{ids: ''}, {}, {ids: ',,'}, {ids: 'not-a-uuid,test-anna'},
                     undefined,
                     {ids: 'x', code: 'TESTA', pf: 'a'.repeat(32)}]) {
          clean();
          const res = await call(ranksApi(), 'GET', query);
          assert.strictEqual(res.statusCode, 200, JSON.stringify(query));
          assert.deepStrictEqual(res.out, {players: {}});
          assert.strictEqual(calls.length, 0, JSON.stringify(query));
        }
      },
  'GET /api/ranks: 10 ids, only the first 8 asked for; ids that are not ids take no place among the 8':
      async () => {
        for (const ids
                 of [HEAVY.slice(0, 10).join(','),
                     'x,'.repeat(12) + HEAVY.slice(0, 10).join(',')]) {
          clean();
          const res = await call(ranksApi(), 'GET', {ids});
          const want = HEAVY.slice(0, 8).sort();
          assert.deepStrictEqual(
              idsIn(calls.find((c) => c.q.startsWith('players?')).q, 'id')
                  .sort(),
              want);
          assert.deepStrictEqual(
              [].concat(...runsCalls().map((c) => idsIn(c.q, 'player_id')))
                  .sort(),
              want);
          assert.deepStrictEqual(Object.keys(res.out.players).sort(), want);
          for (const id of want) {
            assert.strictEqual(res.out.players[id].badge, 'alien');
          }
        }
      },
  'duplicate ids take no place among the 8 (a ×8, then b: both answered)':
      async () => {
        clean();
        const res = await call(
            ranksApi(), 'GET',
            {ids: Array(8).fill(GOLD).concat(MIXED).join(',')});
        assert.deepStrictEqual(
            Object.keys(res.out.players).sort(), [GOLD, MIXED].sort());
        assert.deepStrictEqual(
            idsIn(calls.find((c) => c.q.startsWith('players?')).q, 'id').sort(),
            [GOLD, MIXED].sort());
      },
  'GET /api/ranks: garbage never fails the batch (test-<name> stand-ins, upper case, a bracket, doubles, spaces, an array)':
      async () => {
        clean();
        const junk = [
          'test-anna',
          'TEST-Rider',
          GOLD.toUpperCase(),
          GOLD + '),player_id.not.is.null',
          '',
          'null',
          GOLD,
          ' ' + MIXED + ' ',
          GOLD,
          MIXED,
        ];
        const res = await call(ranksApi(), 'GET', {ids: junk.join(',')});
        assert.strictEqual(res.statusCode, 200);
        assert.deepStrictEqual(
            Object.keys(res.out.players).sort(), [GOLD, MIXED].sort());
        for (const c of calls) {
          for (const id of [...idsIn(c.q, 'id'), ...idsIn(c.q, 'player_id')]) {
            assert(IS_ID.test(id), 'not an id in a request: ' + c.q);
          }
        }
        // ?ids=a&ids=b comes as an array.
        clean();
        const two = await call(ranksApi(), 'GET', {ids: [GOLD, 'x', MIXED]});
        assert.deepStrictEqual(
            Object.keys(two.out.players).sort(), [GOLD, MIXED].sort());
      },
  'GET /api/ranks: an id without a players row is left out; the answer has nothing but name, badge, tiers, bests':
      async () => {
        clean();
        const res = await call(ranksApi(), 'GET', {ids: NOBODY + ',' + NONE});
        assert.deepStrictEqual(
            res.out,
            {players: {[NONE]: Object.assign({name: 'Newbie'}, NEWBIE)}});
      },
  'GET /api/ranks is always fresh, and what a browser asks for does not go into the cache':
      async () => {
        has('standing');
        clean();
        await lib.standing([GOLD]);
        calls = [];
        const res = await call(ranksApi(), 'GET', {ids: GOLD + ',' + NOBODY});
        assert.strictEqual(res.out.players[GOLD].badge, 'expert');
        assert.deepStrictEqual(
            [].concat(...runsCalls().map((c) => idsIn(c.q, 'player_id')))
                .sort(),
            [GOLD, NOBODY].sort(), 'not asked again');
        lib.forget(GOLD);
        await call(ranksApi(), 'GET', {ids: GOLD});
        calls = [];
        await lib.standing([GOLD]);
        assert.strictEqual(
            runsCalls().length, 1, 'the fresh answer went into the cache');
      },
  'POST /api/ranks: 405, as every route answers a wrong method': async () => {
    clean();
    const res = await call(ranksApi(), 'POST', {}, {ids: GOLD});
    assert.strictEqual(res.statusCode, 405);
    assert.deepStrictEqual(res.out, {error: 'method'});
    assert.strictEqual(calls.length, 0);
  },
  // ---- The lobby's proof.
  'a lobby ask: proven true for the proof from the rider\'s own secret (this code, his id, the server\'s day), false for a made-up one; the rest as without a code':
      async () => {
        clean();
        const res = await ask({
          ids: GOLD + ',' + MIXED,
          code: 'TESTA',
          pf: pfOf(SECRETS[GOLD], 'TESTA', GOLD, D) + ',' +
              '0123456789abcdef0123456789abcdef',
        });
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.headers['Cache-Control'], 'no-store');
        assert.deepStrictEqual(res.out, {
          players: {
            [GOLD]:
                Object.assign({name: 'Goldie'}, EXPECT.gold, {proven: true}),
            [MIXED]:
                Object.assign({name: 'Mixed'}, EXPECT.mixed, {proven: false}),
          },
        });
        const hq = hashCalls();
        assert.strictEqual(
            hq.length, 1, 'the secret hashes read ' + hq.length + ' times');
        assert.strictEqual(params(hq[0].q).select, 'id,secret_hash');
        assert.deepStrictEqual(
            idsIn(hq[0].q, 'id').sort(), [GOLD, MIXED].sort());
        clean();
        const both = await ask({
          ids: MIXED + ',' + GOLD,
          code: 'TESTA',
          pf: pfOf(SECRETS[MIXED], 'TESTA', MIXED, D) + ',' +
              pfOf(SECRETS[GOLD], 'TESTA', GOLD, D),
        });
        assert(
            proven(both, MIXED) === true && proven(both, GOLD) === true,
            JSON.stringify(both.out));
      },
  'a lobby ask: the proof of the day before or after counts, two days off not - by the server\'s clock':
      async () => {
        for (const [d, want] of [
                 [D - 1, true], [D, true], [D + 1, true], [D - 2, false],
                 [D + 2, false], [D - 30, false]]) {
          clean();
          const res = await ask({
            ids: GOLD,
            code: 'TESTA',
            pf: pfOf(SECRETS[GOLD], 'TESTA', GOLD, d),
          });
          assert.strictEqual(
              proven(res, GOLD), want,
              'a proof of day ' + (d >= D ? '+' : '') + (d - D));
        }
        // Made just before midnight: still good a day on, not two.
        const p0 = pfOf(SECRETS[GOLD], 'TESTA', GOLD, D);
        clean();
        assert.strictEqual(
            proven(
                await ask({ids: GOLD, code: 'TESTA', pf: p0}, NOW + 60000),
                GOLD),
            true, 'a minute on');
        clean();
        assert.strictEqual(
            proven(
                await ask({ids: GOLD, code: 'TESTA', pf: p0}, NOW + DAY), GOLD),
            true, 'a day on');
        clean();
        assert.strictEqual(
            proven(
                await ask({ids: GOLD, code: 'TESTA', pf: p0}, NOW + 2 * DAY),
                GOLD),
            false, 'two days on');
      },
  'a lobby ask: proven false for another lobby\'s proof, another rider\'s, one from another secret under his id, a made-up one, a malformed one':
      async () => {
        const good = pfOf(SECRETS[GOLD], 'TESTA', GOLD, D);
        const full = crypto.createHmac('sha256', sha(SECRETS[GOLD]))
                         .update('apex-lobby|TESTA|' + GOLD + '|' + D)
                         .digest('hex');
        const bad = {
          'another lobby code': pfOf(SECRETS[GOLD], 'TESTB', GOLD, D),
          'another rider\'s own proof': pfOf(SECRETS[MIXED], 'TESTA', MIXED, D),
          'a made-up secret under his id (his id and name copied)':
              pfOf(hex48('forger'), 'TESTA', GOLD, D),
          'another rider\'s secret under his id':
              pfOf(SECRETS[MIXED], 'TESTA', GOLD, D),
          'made up': 'abcdefabcdefabcdefabcdefabcdefab',
          '31 characters': good.slice(0, 31),
          'upper case': good.toUpperCase(),
          '33 characters': good + '0',
          'the whole HMAC (64)': full,
          'a space in it': good.slice(0, 16) + ' ' + good.slice(17),
          'a space before it': ' ' + good,
          'a space after it': good + ' ',
          'empty': '',
          'his secret\'s hash': sha(SECRETS[GOLD]).slice(0, 32),
          'the key itself': sha(SECRETS[GOLD]),
        };
        assert.strictEqual(full.slice(0, 32), good);
        for (const [why, pf] of Object.entries(bad)) {
          clean();
          const res = await ask({ids: GOLD, code: 'TESTA', pf});
          assert.strictEqual(proven(res, GOLD), false, why);
        }
        clean();
        assert.strictEqual(
            proven(await ask({ids: GOLD, code: 'TESTA'}), GOLD), false,
            'no pf at all');
        clean();
        assert.strictEqual(
            proven(await ask({ids: GOLD, code: 'TESTA', pf: good}), GOLD), true,
            'the good one after all');
      },
  'no code (the menu, the results, the boards): no proven field, no secret hash read, the answer as before - a pf alone changes nothing':
      async () => {
        for (const query of [{ids: GOLD + ',' + MIXED}, {
               ids: GOLD + ',' + MIXED,
               pf: pfOf(SECRETS[GOLD], 'TESTA', GOLD, D) + ',x',
             }]) {
          clean();
          const res = await ask(query);
          assert.deepStrictEqual(
              res.out, {
                players: {
                  [GOLD]: Object.assign({name: 'Goldie'}, EXPECT.gold),
                  [MIXED]: Object.assign({name: 'Mixed'}, EXPECT.mixed),
                },
              },
              JSON.stringify(query));
          assert.strictEqual(hashCalls().length, 0, JSON.stringify(query));
        }
      },
  'a code that is no lobby code: proven false for every player answered, no secret hash read':
      async () => {
        for (const code
                 of ['testa', 'TEST', 'TESTAB', 'TES-A', 'TESTA)', '', ' TESTA',
                     ['TESTA', 'TESTA'], ['TESTA']]) {
          // Proofs made for that very code.
          const c = String(code);
          const pf = pfOf(SECRETS[GOLD], c, GOLD, D) + ',' +
              pfOf(SECRETS[MIXED], c, MIXED, D);
          clean();
          const res = await ask({
            ids: GOLD + ',' + MIXED + ',' + NOBODY,
            code,
            pf: pf + ',' +
                'a'.repeat(32),
          });
          assert.deepStrictEqual(
              Object.keys(res.out.players).sort(), [GOLD, MIXED].sort(),
              JSON.stringify(code));
          for (const id of [GOLD, MIXED]) {
            assert.strictEqual(
                proven(res, id), false, JSON.stringify(code) + ' ' + id);
          }
          assert.deepStrictEqual(
              res.out.players[GOLD],
              Object.assign({name: 'Goldie'}, EXPECT.gold, {proven: false}));
          assert.strictEqual(hashCalls().length, 0, JSON.stringify(code));
        }
      },
  'a pf goes with its id by position: a pair whose id is no id goes with its pf (the next pair still verifies), an id again keeps its first pair, 8 pairs at the most':
      async () => {
        const pg = pfOf(SECRETS[GOLD], 'TESTA', GOLD, D);
        const pm = pfOf(SECRETS[MIXED], 'TESTA', MIXED, D);
        const zero = '0'.repeat(32);
        let res;
        // Stand-ins and an id in capitals before Gold, each with a pf of its
        // own: Gold's and Mixed's are still theirs.
        clean();
        res = await ask({
          ids: ['test-anna', GOLD.toUpperCase(), GOLD, '', MIXED].join(','),
          code: 'TESTA',
          pf: ['zz', pm, pg, pm, pm].join(','),
        });
        assert(
            proven(res, GOLD) === true && proven(res, MIXED) === true,
            JSON.stringify(
                res.out.players &&
                Object.values(res.out.players).map((p) => p.proven)));
        // An id again: its first pair counts. A good pf after a made-up one
        // does not help, a made-up one after a good one does not hurt.
        clean();
        res = await ask({
          ids: [GOLD, GOLD, MIXED].join(','),
          code: 'TESTA',
          pf: [zero, pg, pm].join(','),
        });
        assert(
            proven(res, GOLD) === false && proven(res, MIXED) === true,
            'a good pf on an id again');
        clean();
        res = await ask({
          ids: [GOLD, GOLD, MIXED].join(','),
          code: 'TESTA',
          pf: [pg, zero, pm].join(','),
        });
        assert(
            proven(res, GOLD) === true && proven(res, MIXED) === true,
            'a made-up pf on an id again');
        // Fewer pfs than ids: the rest have none. An array of pfs (?pf=a&pf=b)
        // counts as a list.
        clean();
        res = await ask({ids: GOLD + ',' + MIXED, code: 'TESTA', pf: pg});
        assert(
            proven(res, GOLD) === true && proven(res, MIXED) === false,
            'one pf for two ids');
        clean();
        res = await ask({ids: [GOLD, MIXED], code: 'TESTA', pf: [pg, pm]});
        assert(
            proven(res, GOLD) === true && proven(res, MIXED) === true,
            'arrays');
        // The 8 pairs: 7 heavy riders and Gold after a stand-in, Gold is the
        // 8th and verifies; with 8 heavy riders before him he is not answered.
        clean();
        res = await ask({
          ids: ['x'].concat(HEAVY.slice(0, 7), GOLD).join(','),
          code: 'TESTA',
          pf: ['y']
                  .concat(
                      HEAVY.slice(0, 7).map(
                          (id) => pfOf(SECRETS[id], 'TESTA', id, D)),
                      pg)
                  .join(','),
        });
        assert.strictEqual(Object.keys(res.out.players).length, 8);
        assert(
            Object.values(res.out.players).every((p) => p.proven === true),
            'the 8th pair');
        clean();
        res = await ask({
          ids: HEAVY.slice(0, 8).concat(GOLD).join(','),
          code: 'TESTA',
          pf: HEAVY.slice(0, 8).map(() => zero).concat(pg).join(','),
        });
        assert(
            !res.out.players[GOLD] && Object.keys(res.out.players).length === 8,
            'a 9th pair answered');
      },
  'the secret\'s hash never leaves the server: in no answer (lobby, no code, a code that is none), no log':
      async () => {
        const said = [];
        const keep = {};
        for (const k of ['log', 'info', 'warn', 'error', 'debug']) {
          keep[k] = console[k];
          console[k] = (...a) => {
            said.push(a.map(String).join(' '));
          };
        }
        const out = [];
        try {
          const pf = HEAVY.slice(0, 3)
                         .map((id) => pfOf(SECRETS[id], 'TESTA', id, D))
                         .join(',');
          for (const q
                   of [{ids: HEAVY.slice(0, 3).join(','), code: 'TESTA', pf}, {
                     ids: GOLD + ',' + NONE + ',' + AIDS,
                     code: 'TESTA',
                     pf: 'x,y,z',
                   },
                       {ids: GOLD, code: 'tes'}, {ids: GOLD},
                       {ids: NOBODY, code: 'TESTA', pf: 'a'.repeat(32)}]) {
            clean();
            const res = await ask(q);
            assert.strictEqual(res.statusCode, 200);
            out.push(JSON.stringify(res.out));
          }
          clean();
          FAIL_RUNS = true;
          const fail = await ask({
            ids: GOLD,
            code: 'TESTA',
            pf: pfOf(SECRETS[GOLD], 'TESTA', GOLD, D),
          });
          out.push(JSON.stringify(fail.out));
          assert.strictEqual(fail.statusCode, 502, JSON.stringify(fail.out));
        } finally {
          Object.assign(console, keep);
        }
        const text = out.concat(said).join('\n');
        assert(
            !/secret/i.test(text), 'the word secret in an answer or the log');
        for (const id in SECRETS) {
          assert(
              !text.includes(PLAYERS[id].secret_hash),
              'a secret hash out (' + PLAYERS[id].name + ')');
          assert(
              !text.includes(SECRETS[id]),
              'a secret out (' + PLAYERS[id].name + ')');
        }
      },
  'GET /api/board: every row has its rider\'s badge, every other field as before; the riders asked for once each':
      async () => {
        clean();
        boardRows = BOARD;
        for (const player of [undefined, GOLD]) {
          clean();
          const res = await call(
              boardApi, 'GET',
              Object.assign(
                  {track: 'pass', bike: 'all'}, player ? {player} : {}));
          assert.strictEqual(res.statusCode, 200, JSON.stringify(res.out));
          assert.deepStrictEqual(
              res.out.rows,
              BOARD.map(
                  (r, i) =>
                      Object.assign(before(r, player), {badge: BADGES[i]})));
          assert.strictEqual(res.out.track, 'pass');
          assert.strictEqual(res.out.hash, PRINT.pass);
          assert.strictEqual(res.out.bike, 'all');
          assert.strictEqual(res.out.riders, 6);
          assert.deepStrictEqual(
              res.out.me,
              player ? {place: 3, of: 9, time: 70, runId: 5} : null);
          assert.strictEqual(
              res.headers['Cache-Control'],
              player ? 'no-store' : 'public, s-maxage=10');
          const asked =
              [].concat(...runsCalls().map((c) => idsIn(c.q, 'player_id')));
          assert.deepStrictEqual(
              asked.sort(), [...new Set(BOARD.map((r) => r.player_id))].sort());
        }
        clean();
        boardRows = [];
        const empty =
            await call(boardApi, 'GET', {track: 'pass', bike: 'corsa'});
        assert.deepStrictEqual(empty.out.rows, []);
        assert.strictEqual(runsCalls().length, 0);
      },
  'two GET /api/board within 60 s make one runs request in total': async () => {
    clean();
    boardRows = BOARD;
    const now = Date.now;
    try {
      const a = await call(boardApi, 'GET', {track: 'pass', bike: 'all'});
      Date.now = () => now() + 30000;
      const b = await call(
          boardApi, 'GET', {track: 'pass', bike: 'all', player: GOLD});
      assert.strictEqual(
          runsCalls().length, 1, runsCalls().length + ' runs requests');
      for (const r of [a, b]) {
        assert.deepStrictEqual(r.out.rows.map((x) => x.badge), BADGES);
      }
    } finally {
      Date.now = now;
    }
  },
  'GET /api/board: the runs request failing (500), the board still answers 200, badge null on every row':
      async () => {
        clean();
        boardRows = BOARD;
        FAIL_RUNS = true;
        const warn = console.warn;
        const said = [];
        console.warn = (...a) => said.push(a.join(' '));
        let res;
        try {
          res = await call(
              boardApi, 'GET', {track: 'pass', bike: 'all', player: GOLD});
        } finally {
          console.warn = warn;
        }
        assert.strictEqual(res.statusCode, 200, JSON.stringify(res.out));
        assert.strictEqual(runsCalls().length, 1);
        assert.deepStrictEqual(
            res.out.rows,
            BOARD.map((r) => Object.assign(before(r, GOLD), {badge: null})));
        assert.deepStrictEqual(
            res.out.me, {place: 3, of: 9, time: 70, runId: 5});
        assert.strictEqual(res.out.riders, 6);
        // A failure is not kept.
        FAIL_RUNS = false;
        calls = [];
        const next = await call(boardApi, 'GET', {track: 'pass', bike: 'all'});
        assert.deepStrictEqual(next.out.rows.map((r) => r.badge), BADGES);
      },
  'POST /api/run of a kept run forgets that rider (his next standing asks the database), no one else; its answer as before':
      async () => {
        has('standing');
        has('forget');
        clean();
        const rec = record();
        await lib.standing([RUNNER, GOLD]);
        calls = [];
        await lib.standing([RUNNER, GOLD]);
        assert.strictEqual(runsCalls().length, 0, 'not kept');
        const res = await call(runApi, 'POST', undefined, {
          player: {id: RUNNER, secret: SECRET},
          track: 'pass',
          bike: 'corsa',
          time: rec.time,
          tape: rec.packed,
          physics: lib.PHYSICS,
        });
        assert(
            res.out.ok && res.out.kept && res.out.improved,
            JSON.stringify(res.out));
        assert.deepStrictEqual(Object.keys(res.out).sort(), [
          'best',
          'improved',
          'kept',
          'ok',
          'rank',
          'rankAll',
          'runId',
          'snaps',
          'time',
        ]);
        assert.deepStrictEqual(res.out.rank, {place: 3, of: 9});
        assert.deepStrictEqual(res.out.rankAll, {place: 3, of: 9});
        calls = [];
        await lib.standing([RUNNER, GOLD]);
        assert.deepStrictEqual(
            runsCalls().map((c) => idsIn(c.q, 'player_id')), [[RUNNER]]);
      },
  // ---- The record crown: the runs of these tests alone in the table
  // (withRuns), on waldring; ids 900+.
  'records(): the record over every bike and weather and the wet record, on the track as it is now; a tie to the earlier; kept 10 s, a failure not':
      async () => {
        await withRuns(CROWN_RUNS, async () => {
          clean();
          const R = await Rec.records('waldring');
          assert.deepStrictEqual(R, {
            top: {runId: 902, playerId: GOLD, bike: 'saetta', time: 61.5},
            wet: {runId: 905, playerId: MIXED, bike: 'strada', time: 66},
          });
          assert.strictEqual(recCalls().length, 2);
          await Rec.records('waldring');
          assert.strictEqual(recCalls().length, 2, 'not kept');
          const now = Date.now;
          try {
            Date.now = () => now() + 11000;
            await Rec.records('waldring');
            assert.strictEqual(recCalls().length, 4, 'kept past 10 s');
          } finally {
            Date.now = now;
          }
          assert.deepStrictEqual(
              await Rec.records('pass'), {top: null, wet: null});
          clean();
          FAIL_RUNS = true;
          await assert.rejects(Rec.records('waldring'));
          FAIL_RUNS = false;
          assert((await Rec.records('waldring')).top, 'a failure kept');
        });
      },
  'crownOf: top, wet, both, null; a wet run that is the record is one crown (top)':
      async () => {
        const R = {
          top: {runId: 1, playerId: GOLD},
          wet: {runId: 2, playerId: MIXED},
        };
        assert.strictEqual(Rec.crownOf(R, GOLD), 'top');
        assert.strictEqual(Rec.crownOf(R, MIXED), 'wet');
        assert.strictEqual(Rec.crownOf(R, INTER), null);
        assert.strictEqual(
            Rec.crownOf({top: R.top, wet: {runId: 3, playerId: GOLD}}, GOLD),
            'both');
        assert.strictEqual(Rec.crownOf({top: R.top, wet: R.top}, GOLD), 'top');
        assert.strictEqual(Rec.crownOf({top: null, wet: null}, GOLD), null);
        assert.strictEqual(Rec.crownOf(null, GOLD), null);
      },
  'GET /api/board: rec - the record\'s run id, the wet record with its name (from the rows, else from players), on a bike\'s board too; none when the records fail':
      async () => {
        await withRuns(CROWN_RUNS, async () => {
          clean();
          boardRows = [
            brow(1, GOLD, 'Goldie', 'saetta', {run_id: 902}),
            brow(2, MIXED, 'Mixed', 'strada', {run_id: 905, weather: 'wet'}),
          ];
          let res =
              await call(boardApi, 'GET', {track: 'waldring', bike: 'all'});
          assert.deepStrictEqual(res.out.rec, {
            top: 902,
            wet: {runId: 905, name: 'Mixed', bike: 'strada', time: 66},
          });
          clean();
          boardRows = [brow(1, INTER, 'Inter', 'duetto', {run_id: 950})];
          res =
              await call(boardApi, 'GET', {track: 'waldring', bike: 'duetto'});
          assert.deepStrictEqual(
              res.out.rec, {
                top: 902,
                wet: {runId: 905, name: 'Mixed', bike: 'strada', time: 66},
              },
              'not from players');
          assert.strictEqual(res.out.rows[0].runId, 950);
          clean();
          FAIL_RUNS = true;
          const warn = console.warn;
          console.warn = () => {};
          try {
            res = await call(boardApi, 'GET', {track: 'waldring', bike: 'all'});
          } finally {
            console.warn = warn;
            FAIL_RUNS = false;
          }
          assert.strictEqual(res.statusCode, 200);
          assert(!('rec' in res.out), 'rec without records');
        });
        // The wet run is the record.
        await withRuns(
            CROWN_RUNS.map(
                (r) => (
                    r.id === 905 ? Object.assign({}, r, {time_ms: 61000}) : r)),
            async () => {
              clean();
              boardRows = [];
              const res =
                  await call(boardApi, 'GET', {track: 'waldring', bike: 'all'});
              assert.deepStrictEqual(res.out.rec, {top: 905, wet: null});
            });
      },
  'GET /api/ranks with track: crown for the record holders (top, wet, both), none for the rest; no crown without a track or with one that is none':
      async () => {
        await withRuns(
            CROWN_RUNS.concat([{
              id: 910,
              player_id: GOLD,
              track: 'waldring',
              track_hash: PRINT.waldring,
              bike: 'duetto',
              time_ms: 70000,
              weather: 'wet',
              created_at: '2026-12-02',
            }]),
            async () => {
              clean();
              let res = await ask(
                  {ids: [GOLD, MIXED, INTER].join(','), track: 'waldring'});
              assert.strictEqual(res.out.players[GOLD].crown, 'top');
              assert.strictEqual(res.out.players[MIXED].crown, 'wet');
              assert(!('crown' in res.out.players[INTER]));
              for (const t
                       of [undefined, 'nowhere', 'constructor', '__proto__']) {
                clean();
                res =
                    await ask(Object.assign({ids: GOLD}, t ? {track: t} : {}));
                assert.strictEqual(res.statusCode, 200);
                assert(!('crown' in res.out.players[GOLD]), String(t));
              }
              clean();
              res = await ask({
                ids: [GOLD, MIXED].join(','),
                track: 'waldring',
                code: 'ABCDE',
                pf: ',',
              });
              assert.strictEqual(res.out.players[GOLD].crown, 'top');
              assert.strictEqual(res.out.players[GOLD].proven, false);
            });
        await withRuns(
            CROWN_RUNS.concat([{
              id: 911,
              player_id: GOLD,
              track: 'waldring',
              track_hash: PRINT.waldring,
              bike: 'duetto',
              time_ms: 64000,
              weather: 'wet',
              created_at: '2026-12-02',
            }]),
            async () => {
              clean();
              const res = await ask({ids: GOLD, track: 'waldring'});
              assert.strictEqual(res.out.players[GOLD].crown, 'both');
            });
      },
};
// The record tests' runs on waldring: GOLD's 61.5 dry record (902), a tie by
// INTER later (903), an older print's faster run (901), MIXED's 66 wet (905).
const CROWN_RUNS = [
  {
    id: 901,
    player_id: INTER,
    track: 'waldring',
    track_hash: 'old-print',
    bike: 'corsa',
    time_ms: 50000,
    weather: 'dry',
    created_at: '2026-11-01',
  },
  {
    id: 902,
    player_id: GOLD,
    track: 'waldring',
    track_hash: PRINT.waldring,
    bike: 'saetta',
    time_ms: 61500,
    weather: 'dry',
    created_at: '2026-12-01',
  },
  {
    id: 903,
    player_id: INTER,
    track: 'waldring',
    track_hash: PRINT.waldring,
    bike: 'corsa',
    time_ms: 61500,
    weather: 'dry',
    created_at: '2026-12-05',
  },
  {
    id: 904,
    player_id: NONE,
    track: 'pass',
    track_hash: PRINT.pass + 'x',
    bike: 'corsa',
    time_ms: 40000,
    weather: 'wet',
    created_at: '2026-12-01',
  },
  {
    id: 905,
    player_id: MIXED,
    track: 'waldring',
    track_hash: PRINT.waldring,
    bike: 'strada',
    time_ms: 66000,
    weather: 'wet',
    created_at: '2026-12-03',
  },
  {
    id: 906,
    player_id: INTER,
    track: 'waldring',
    track_hash: PRINT.waldring,
    bike: 'strada',
    time_ms: 67000,
    weather: 'wet',
    created_at: '2026-12-01',
  },
];
// Runs f with list (filled up with pro, keys, no LENKHILFE) as the only runs
// in the made-up table, then puts the runs back.
async function withRuns(list, f) {
  const was = RUNS.splice(
      0, RUNS.length,
      ...list.map(
          (r) => Object.assign(
              {level: 'pro', device: 'keys', steer_assist: false}, r)));
  try {
    await f();
  } finally {
    RUNS.splice(0, RUNS.length, ...was);
  }
}
(async () => {
  for (const [n, f] of Object.entries(T)) {
    try {
      await f();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log('FAIL ' + n + ': ' + e.message);
    }
  }
  console.log(bad ? bad + ' failed' : 'all passed');
  process.exit(bad ? 1 : 0);
})();
