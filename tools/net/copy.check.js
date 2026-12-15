/**
 * @fileoverview The copy check on the board (api/_copy.js in api/run.js).
 *
 * Runs in Node, no browser, no database:
 *
 *     node tools/net/copy.check.js        exits with 1 if any test fails
 *
 * /api/ghost hands out every stored tape and a tape is bound to no player, so
 * a rider could hand in another's tape through POST /api/run and have its time
 * on the board, the ranks and the record crown. Checked here, on tapes the AI
 * rides, against a made-up database:
 * - a pass run that is another rider's stored ride (also with the steer keys
 *   scaled to 0.5 on the keys with LENKHILFE, which rides the same ride) is
 *   refused { ok: false, reason: 'copy' }, before anything is written;
 * - an honest ride near the same time, and the rider's own old tape handed in
 *   again, are written as ever (the 9 keys);
 * - a stored tape that cannot be read is passed over: a copy beside it is
 *   still one, an honest ride beside it is written;
 * - the board asks only for other riders' runs (player_id=neq.), the nearest 5
 *   each side within 1 s, on the track's print, bike, weather;
 * - a circuit lap marked as a best that is a copy: not written,
 *   { ok, time, kept: false, copy: true } with the chain's next link; a lap
 *   that is no best is not checked for the board at all;
 * - the check failing (the database) is said in the log and the run written;
 * - js/game.js has the German and English words for 'copy'.
 */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
// The made-up database below; the chain signs with this key too.
process.env.APEX_SUPABASE_URL = 'http://db.test';
process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';
const lib = require('../../api/_lib.js');
const {AX} = lib;
const Copy = require('../../api/_copy.js');
const runApi = require('../../api/run.js');
const {verify} = require('../../api/_verify.js');
// The server does not need the AI; the recordings here do.
require('../../js/ai.js');

const uid = (n) => 'abcdef00-0000-4000-8000-' + String(n).padStart(12, '0');
const ID = {
  Anna: uid(1),
  Ben: uid(2),
  Cleo: uid(3),
};
const SECRET = (id) => 'a-secret-of-twenty-chars-' + id;
const PRINT = {
  pass: lib.track('pass').hash,
  capovento: lib.track('capovento').hash,
};

// The made-up database: STORE holds the stored runs with their tapes (data).
// Models runs? / tapes? / players? with select, eq. / neq. / in.(..), gte. /
// lte. / lt. on time_ms, order on time_ms and limit, and the RPCs api/run.js
// calls. Anything else goes to `wrong` and throws.
let STORE = [];
let FAIL = {};
let calls = [];
let wrong = [];
let said = [];
let seq = 0;
const COLS = {
  runs: [
    'id',
    'player_id',
    'track',
    'track_hash',
    'bike',
    'weather',
    'time_ms',
    'created_at',
  ],
  tapes: ['run_id', 'data'],
  players: ['id', 'name', 'secret_hash'],
};
/**
 *
 */
function table(name, q, rows) {
  const cols = COLS[name];
  const no = (kv) => {
    throw new Error('not modelled: ' + name + '?..' + kv);
  };
  let sel = null;
  let lim = null;
  let ord = null;
  for (const kv of (q.split('?')[1] || '').split('&')) {
    const i = kv.indexOf('=');
    const k = kv.slice(0, i);
    const v = kv.slice(i + 1);
    if (k === 'select') {
      sel = v.split(',');
      if (sel.some((c) => !cols.includes(c))) no(kv);
      continue;
    }
    if (k === 'limit') {
      lim = Number(v);
      continue;
    }
    if (k === 'order') {
      ord = /^time_ms\.(asc|desc)$/.exec(v) || no(kv);
      continue;
    }
    const m = /^(eq|neq|in|gte|lte|lt)\.(.*)$/.exec(v);
    if (!cols.includes(k) || !m) no(kv);
    const op = m[1];
    const x = m[2];
    if (op === 'in') {
      const list = (/^\((.*)\)$/.exec(x) || no(kv))[1].split(',');
      rows = rows.filter((r) => list.includes(String(r[k])));
      continue;
    }
    if (op === 'eq' || op === 'neq') {
      rows = rows.filter((r) => (op === 'neq') !== (String(r[k]) === x));
      continue;
    }
    if (k !== 'time_ms' || !/^-?\d+$/.test(x)) no(kv);
    const n = Number(x);
    rows = rows.filter(
        (r) =>
            (op === 'gte'     ? r[k] >= n :
                 op === 'lte' ? r[k] <= n :
                                r[k] < n));
  }
  if (ord) {
    rows = rows.slice().sort(
        (a, b) => (a.time_ms - b.time_ms) * (ord[1] === 'asc' ? 1 : -1));
  }
  if (lim != null) rows = rows.slice(0, lim);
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
  try {
    if (q.startsWith('runs?')) {
      return FAIL.runs ? {
        ok: false,
        status: FAIL.runs,
        text: async () => '{"message":"boom"}',
      } :
                         ok(table('runs', q, STORE));
    }
    if (q.startsWith('tapes?')) {
      return FAIL.tapes ?
          {
            ok: false,
            status: FAIL.tapes,
            text: async () => '{"message":"boom"}',
          } :
          ok(table(
              'tapes', q, STORE.map((r) => ({run_id: r.id, data: r.data}))));
    }
    if (q.startsWith('players?')) {
      return ok(table(
          'players', q,
          Object.entries(ID).map(
              ([n, id]) => ({id, name: n, secret_hash: lib.sha(SECRET(id))}))));
    }
  } catch (e) {
    wrong.push(e.message);
    throw e;
  }
  if (q === 'rpc/apex_hit') return ok(true);
  if (q === 'rpc/apex_rank') return ok([{rank: 1, total: 1}]);
  if (q === 'rpc/apex_submit') {
    const run = {
      id: ++seq,
      player_id: body.p_player,
      track: body.p_track,
      track_hash: body.p_hash,
      bike: body.p_bike,
      weather: body.p_weather,
      time_ms: body.p_time_ms,
      data: body.p_tape,
    };
    STORE.push(run);
    return ok([{o_run_id: run.id, o_improved: true, o_best_ms: run.time_ms}]);
  }
  wrong.push('this request: ' + q);
  throw new Error('not modelled: ' + q);
};
for (const k of ['log', 'info', 'warn', 'error', 'debug']) {
  console[k] = (...a) => {
    said.push(k + ': ' + a.map(String).join(' '));
  };
}
const print = (s) => process.stdout.write(s + '\n');
const clean = () => {
  STORE = [];
  FAIL = {};
  calls = [];
  wrong = [];
  said = [];
};
const submits = () => calls.filter((c) => c.q === 'rpc/apex_submit');
const tapeCalls = () => calls.filter((c) => c.q.startsWith('tapes?'));
const copyCalls = () =>
    calls.filter((c) => c.q.startsWith('runs?') && c.q.includes('time_ms='));

// The AI rides a track on a bike, dry, taped as the game does (as
// tools/net/challenge.check.js records): to the top of a pass, or to the end
// of a circuit's first lap. keys: as a player on the keys with LENKHILFE (the
// default), the steer key held (+-1) the way the road bends.
const H = 1 / 120;
/**
 *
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
let REC = null;
const rec = () => REC || (REC = {
                    A: record('pass', 'saetta', 0.85, 3),
                    B: record('pass', 'saetta', 0.85, 4),
                    KA: record('pass', 'saetta', 0.6, 3, true),
                    KB: record('pass', 'saetta', 0.6, 4, true),
                    L: record('capovento', 'corsa', 0.85, 3),
                  });
const msOf = (r) => Math.round(r.time * 1000);
const zipped = (o) =>
    'gz:' + zlib.gzipSync(JSON.stringify(o)).toString('base64');
// A stored run on the Pass, Saetta, dry, with its tape as apex_submit keeps
// it.
const stored = (who, r, o) => Object.assign(
    {
      id: ++seq,
      player_id: ID[who],
      track: 'pass',
      track_hash: PRINT.pass,
      bike: 'saetta',
      weather: 'dry',
      time_ms: msOf(r),
      created_at: '2026-12-10T08:00:00.000Z',
    },
    o, {data: zipped(r.packed)});
const shift = (r, f) => {
  const p = JSON.parse(JSON.stringify(r.packed));
  f(p.ch, p);
  return {packed: p, time: r.time};
};
const half = (c) => {
  for (let i = 1; i < c[0].length; i += 2) {
    if (c[0][i] !== 0) c[0][i] = Math.sign(c[0][i]) * 0.5;
  }
};
const ridesTo = (r) => {
  const v = verify(lib.track('pass'), 'saetta', r.packed, null);
  assert(v.ok, JSON.stringify(v));
  return Math.round(v.time * 1000);
};
/**
 *
 */
async function post(who, r, o) {
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(t) {
      this.text = t;
      this.out = JSON.parse(t);
    },
  };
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
  await runApi({method: 'POST', body, headers: {}}, res);
  assert.deepStrictEqual(
      wrong, [], 'a request the made-up database does not model');
  assert.strictEqual(res.statusCode, 200, res.text + ' ' + said.join(' | '));
  return res;
}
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
const REFUSED = {
  ok: false,
  reason: 'copy',
};
const refused = (res, why) => {
  assert.deepStrictEqual(res.out, REFUSED, why);
  assert.strictEqual(submits().length, 0, why + ': written');
};
const written = (res, why) => {
  assert(res.out.ok && res.out.kept, why + ' ' + res.text);
  assert.deepStrictEqual(Object.keys(res.out).sort(), NINE, why);
  assert.strictEqual(submits().length, 1, why);
};
// The board's two asks: other riders' runs only, 5 at or above the ride's ms
// (up to 1 s slower), 5 below it (up to 1 s faster).
const boardQuery = (track, bike, ms, pid) => {
  const q = 'runs?select=id&track=eq.' + track + '&track_hash=eq.' +
      PRINT[track] + '&bike=eq.' + bike + '&weather=eq.dry';
  return [
    q + '&time_ms=gte.' + ms + '&time_ms=lte.' + (ms + 1000) +
        '&player_id=neq.' + pid + '&order=time_ms.asc&limit=5',
    q + '&time_ms=gte.' + (ms - 1000) + '&time_ms=lt.' + ms +
        '&player_id=neq.' + pid + '&order=time_ms.desc&limit=5',
  ];
};

let bad = 0;
const T = {
  'a copy of another rider\'s stored run is refused as copy, nothing written; the board asks for other riders\' runs only':
      async () => {
        const {A} = rec();
        const t = msOf(A);
        clean();
        STORE = [stored('Ben', A, {time_ms: t + 400})];
        const res = await post('Anna', A);
        refused(res, 'a plain copy');
        assert.deepStrictEqual(
            copyCalls().map((c) => c.q),
            boardQuery('pass', 'saetta', t, ID.Anna));
        assert.deepStrictEqual(
            tapeCalls().map((c) => c.q),
            ['tapes?select=run_id,data&run_id=in.(' + STORE[0].id + ')']);
        // With the positions gone and the revs at the start moved: the same
        // ride, a copy.
        const m = JSON.parse(JSON.stringify(A.packed));
        delete m.st;
        m.snap.rpm += 50;
        clean();
        STORE = [stored('Ben', A)];
        refused(
            await post('Anna', {packed: m, time: A.time}),
            'st gone, revs moved');
        assert.deepStrictEqual(said, []);
      },
  'a copy with the steer keys scaled to 0.5 on the keys with LENKHILFE rides the same ride and is refused, either way round':
      async () => {
        const {KA} = rec();
        const t = msOf(KA);
        const H2 = shift(KA, half);
        assert(
            KA.packed.ch[0].some((v, i) => i % 2 === 1 && Math.abs(v) === 1) &&
                KA.packed.ch[6].some(
                    (v, i) =>
                        i % 2 === 1 && v === AX.packFlags({leanAssist: true})),
            'KA is no keyed LENKHILFE tape');
        assert(
            H2.packed.ch[0].some((v, i) => i % 2 === 1 && Math.abs(v) === 0.5),
            'nothing halved');
        assert.strictEqual(ridesTo(H2), t, 'the halved keys ride another ride');
        clean();
        STORE = [stored('Ben', KA)];
        refused(await post('Anna', H2), 'the halved keys handed in');
        clean();
        STORE = [stored('Ben', H2)];
        refused(await post('Anna', KA), 'the halved keys stored');
      },
  'an honest ride near the same time is written: another rider\'s own ride at the very same ms, another keyed ride':
      async () => {
        const {A, B, KA, KB} = rec();
        clean();
        STORE = [stored('Ben', B, {time_ms: msOf(A)})];
        written(await post('Anna', A), 'another ride at the same ms');
        assert.strictEqual(tapeCalls().length, 1, 'not looked at');
        clean();
        STORE = [stored('Ben', KB, {time_ms: msOf(KA)})];
        written(await post('Anna', KA), 'another keyed ride');
        assert.strictEqual(tapeCalls().length, 1);
        // The throttle 0.02 off in every step: another ride (not within 0.01).
        clean();
        STORE = [stored('Ben', shift(A, (c) => {
                          for (let i = 1; i < c[1].length; i += 2) {
                            c[1][i] += 0.02;
                          }
                        }))];
        written(await post('Anna', A), 'the throttle 0.02 off');
        assert.deepStrictEqual(said, []);
      },
  'your own old tape handed in again is written (the board does not look at your own runs); another rider\'s copy of it is not':
      async () => {
        const {A, KA} = rec();
        clean();
        STORE = [stored('Anna', A, {time_ms: msOf(A) + 300})];
        written(await post('Anna', A), 'his own old tape');
        assert.deepStrictEqual(tapeCalls(), [], 'his own looked at');
        clean();
        STORE = [stored('Anna', shift(KA, half))];
        written(await post('Anna', KA), 'his own halved keys');
        // The run just written is Anna's: Ben handing it in is a copy.
        clean();
        written(await post('Anna', A), 'first');
        calls = [];
        refused(await post('Ben', A), 'Ben hands in Anna\'s run just written');
      },
  'a stored tape that cannot be read is skipped: a copy beside it is still one, an honest ride beside it written':
      async () => {
        const {A} = rec();
        const t = msOf(A);
        const broken = () =>
            [Object.assign(stored('Ben', A, {time_ms: t + 1}), {data: '{nope'}),
             Object.assign(
                 stored('Cleo', A, {time_ms: t - 1}), {data: zipped({n: 0})}),
             Object.assign(
                 stored('Ben', A, {time_ms: t + 2}), {data: 'gz:not-gzip'}),
             Object.assign(stored('Cleo', A, {time_ms: t + 3}), {data: null})];
        clean();
        STORE = broken();
        written(await post('Anna', A), 'only broken tapes near it');
        assert.strictEqual(tapeCalls().length, 1);
        clean();
        STORE = broken().concat(stored('Cleo', A, {time_ms: t + 5}));
        refused(await post('Anna', A), 'a copy beside broken tapes');
        assert.deepStrictEqual(said, []);
      },
  'not looked at: the same tape stored more than 1 s off, on another bike, weather or print':
      async () => {
        const {A} = rec();
        const t = msOf(A);
        for (const o
                 of [{time_ms: t + 1001}, {time_ms: t - 1001}, {bike: 'corsa'},
                     {weather: 'wet'}, {track_hash: PRINT.capovento}]) {
          clean();
          STORE = [stored('Ben', A, o)];
          written(await post('Anna', A), JSON.stringify(o));
          assert.deepStrictEqual(tapeCalls(), [], JSON.stringify(o));
        }
      },
  'a circuit: a best lap that is a copy is not written, the chain goes on (copy: true); a lap that is no best is not checked for the board':
      async () => {
        const {L} = rec();
        const lap = {
          track: 'capovento',
          bike: 'corsa',
          lap: 1,
          chain: null,
          best: true,
        };
        clean();
        let res = await post('Anna', L, lap);
        const t = Math.round(res.out.time * 1000);
        assert(res.out.ok && res.out.kept, res.text);
        assert.strictEqual(submits().length, 1);
        assert.deepStrictEqual(
            copyCalls().map((c) => c.q),
            boardQuery('capovento', 'corsa', t, ID.Anna));
        // Anna's lap now stored: Ben hands it in as his best. Not written, the
        // chain's next link all the same.
        calls = [];
        res = await post('Ben', L, lap);
        assert.deepStrictEqual(
            Object.keys(res.out).sort(),
            ['at', 'chain', 'copy', 'kept', 'ok', 'time']);
        assert.strictEqual(res.out.ok, true);
        assert.strictEqual(res.out.kept, false);
        assert.strictEqual(res.out.copy, true);
        assert(
            typeof res.out.chain === 'string' && Number.isInteger(res.out.at),
            res.text);
        assert.strictEqual(submits().length, 0);
        // ... and as a lap that is no best: checked and chained as ever, no
        // board check.
        calls = [];
        res = await post('Ben', L, Object.assign({}, lap, {best: false}));
        assert.deepStrictEqual(
            Object.keys(res.out).sort(), ['at', 'chain', 'kept', 'ok', 'time']);
        assert.deepStrictEqual(copyCalls(), []);
        assert.deepStrictEqual(tapeCalls(), []);
      },
  'the check failing (the database) is said in the log and the run written; nothing of the secret in it':
      async () => {
        const {A} = rec();
        for (const fail of [{runs: 500}, {tapes: 500}]) {
          // A copy there, were it looked at.
          clean();
          FAIL = fail;
          STORE = [stored('Ben', A)];
          const res = await post('Anna', A);
          const w = JSON.stringify(fail);
          written(res, w);
          assert.strictEqual(said.length, 1, w + ': ' + said.join(' | '));
          assert(/^warn: run: not checked for a copy/.test(said[0]), said[0]);
          assert(
              !said[0].includes(SECRET(ID.Anna)) && !said[0].includes('secret'),
              'the secret in the log');
        }
      },
  'the helpers: steerOf reads only the direction on the keys with LENKHILFE; agree counts the steps ridden':
      async () => {
        const t = {
          n: 2,
          inp: new Float32Array([0.5, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0, 0]),
          fl: [
            AX.packFlags({leanAssist: true}),
            AX.packFlags({leanAssist: true, steerAnalog: true}),
          ],
        };
        assert.strictEqual(Copy.steerOf(t, 0), 1);
        assert.strictEqual(Copy.steerOf(t, 1), 0.5);
        const u = {
          n: 2,
          inp: new Float32Array([1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0]),
          fl: t.fl,
        };
        assert.strictEqual(Copy.agree(t, u, 2), 0.5);
        assert.strictEqual(Copy.agree(t, u, 1), 1);
        assert.strictEqual(Copy.storedTape('{nope'), null);
        assert.strictEqual(Copy.storedTape(null), null);
      },
  'js/game.js says copy in German and English, calmly': async () => {
    const g = fs.readFileSync(
        path.join(__dirname, '..', '..', 'js', 'game.js'), 'utf8');
    assert(
        /copy: 'gleiche Eingaben wie die Fahrt eines anderen Fahrers'/.test(g),
        'no German word for copy');
    assert(
        /copy: 'same inputs as another rider\\'s run'/.test(g),
        'no English word for copy');
    assert(/if \(r\.copy\) toast\(/.test(g), 'a copied best lap is not said');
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
